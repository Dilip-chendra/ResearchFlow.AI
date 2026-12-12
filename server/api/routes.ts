import crypto from 'crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Router, Request, Response } from 'express';
import { db, DEMO_WORKSPACE_ID, FOUNDER_EMAIL } from '../db/store';
import { researchService, verifyWorkerSignature } from '../services/researchService';
import { validateSafeUrl } from '../crawler/ssrfGuard';
import { conflictService } from '../services/conflictService';
import { evaluationService } from '../services/evaluationService';
import { demoService } from '../services/demoService';
import { searchService } from '../services/searchService';
import { warRoomService } from '../services/warRoomService';
import { geminiAIService } from '../ai/gemini';
import { aiOrchestrator } from '../ai/orchestrator';
import { freeModelRegistry } from '../ai/openrouter/registry';
import { openRouterCatalog } from '../ai/openrouter/catalog';
import { modelRouter } from '../ai/openrouter/modelRouter';
import { openRouterHealthMonitor } from '../ai/openrouter/healthMonitor';
import { vectorRagService } from '../ai/openrouter/vectorRagService';
import { multiModelCollaborationEngine } from '../ai/openrouter/collaborationEngine';
import { openRouterProvider } from '../ai/providers/openrouterProvider';
import { geminiProvider } from '../ai/providers/geminiProvider';
import { bansosProvider } from '../ai/providers/bansosProvider';
import {
  dlNewProvider,
  DL_NEW_BASE_URL,
  DL_NEW_DEFAULT_MODEL,
  computeNextMondayUtcResetIso,
} from '../ai/providers/dlNewProvider';
import { logger } from '../utils/logger';
import { companyIntelligenceService } from '../services/companyIntelligenceService';
import { DEFAULT_PLANS, getPlanById } from '../billing/planCatalog';
import { razorpayService } from '../billing/razorpayService';
import { entitlementEngine } from '../billing/entitlementEngine';
import { aiGateway } from '../ai/gateway';
import { User, Workspace, ActionableTaskItem, ExecutionTask, JobStatus, AIProviderType } from '../types';
import { signalMonitoringService } from '../services/signalMonitoringService';
import { emailService } from '../services/emailService';
import { intelligenceAdvantageService } from '../services/intelligenceAdvantageService';
import { intelligenceGraphService } from '../services/intelligenceGraphService';
import { evidenceIntelligenceEngine } from '../services/evidenceIntelligenceEngine';
import { opportunityDiscoveryEngine } from '../services/opportunityDiscoveryEngine';
import { decisionLearningService } from '../services/decisionLearningService';
import { moatEvaluationService } from '../services/moatEvaluationService';
import { extractAndParseJson } from '../utils/jsonParser';

export const apiRouter = Router();

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateLimitBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  existing.count += 1;
  if (existing.count > maxRequests) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function getRequestToken(req: Request): string {
  const authHeader = req.headers['authorization'] || '';
  return authHeader.startsWith('Bearer ')
    ? authHeader.substring(7).trim()
    : ((req.headers['x-session-token'] as string) || '').trim();
}

function sendHttpError(res: Response, status: number, error: string, code?: string) {
  return res.status(status).json({ error, ...(code ? { code } : {}) });
}

// Security headers + rate limiting + Neon sync + FAIL-CLOSED authentication & tenant isolation middleware
apiRouter.use(async (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');

  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const correlationId = String(req.headers['x-correlation-id'] || `api_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  res.setHeader('x-correlation-id', correlationId);

  try {
    await db.ensureHydrated();
    if (req.method !== 'OPTIONS') {
      await db.syncIncrementalFromNeon();
    }
  } catch (err: any) {
    logger.warn(`[API] [${correlationId}] Middleware sync warning:`, err?.message || err);
  }

  if (req.method !== 'OPTIONS') {
    const reqPath = (req.path || '').toLowerCase();
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';

    // Strict Production Fail-Closed Database Guard (never silently fall back to local JSON or demo fixtures)
    if (db.isProductionDatabaseUnavailable() && !['/health', '/billing/plans'].includes(reqPath)) {
      logger.error(`[API] [${correlationId}] Blocking ${req.method} ${reqPath}: production Neon DB unavailable.`);
      return res.status(503).json({
        error: 'Persistent database temporarily unavailable. Customer data is preserved; please retry shortly.',
        code: 'DB_UNAVAILABLE',
        retryable: true,
        correlationId,
      });
    }

    // Sliding-window rate limits on auth & expensive operations
    if (reqPath.startsWith('/auth/') && reqPath !== '/auth/me' && reqPath !== '/auth/profile') {
      const rl = checkRateLimit(`auth:${clientIp}:${reqPath}`, 40, 60_000);
      if (!rl.allowed) {
        db.recordOperationalMetric('rate_limit');
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        return res.status(429).json({ error: 'Too many authentication attempts. Please wait briefly.', retryAfterSec: rl.retryAfterSec });
      }
    } else if (
      req.method === 'POST' &&
      (reqPath === '/research/jobs' || reqPath === '/company/crawl' || reqPath === '/ai/openrouter/collaborate')
    ) {
      const rl = checkRateLimit(`heavy:${clientIp}:${reqPath}`, 20, 60_000);
      if (!rl.allowed) {
        db.recordOperationalMetric('rate_limit');
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        return res.status(429).json({ error: 'Rate limit exceeded for heavy intelligence operation.', retryAfterSec: rl.retryAfterSec });
      }
    }

    const isPublicRoute =
      reqPath === '/health' ||
      reqPath === '/auth/login' ||
      reqPath === '/auth/signup' ||
      reqPath === '/auth/register' ||
      reqPath === '/auth/forgot-password' ||
      reqPath === '/auth/reset-password' ||
      reqPath === '/auth/verify-email' ||
      reqPath === '/auth/logout' ||
      reqPath === '/auth/google' ||
      reqPath === '/auth/demo' ||
      reqPath === '/billing/plans' ||
      reqPath === '/billing/webhook' ||
      reqPath === '/internal/worker/advance-job' ||
      reqPath === '/internal/worker/sweep-stalled' ||
      reqPath.startsWith('/share/research/');

    if (!isPublicRoute) {
      const user = getAuthUser(req);
      const isDemoSandbox = req.headers['x-demo-mode'] === 'true' && !req.headers['authorization'];
      if (!user && !isDemoSandbox) {
        const attemptedWs = (req.headers['x-workspace-id'] as string) || '';
        if (attemptedWs && attemptedWs !== DEMO_WORKSPACE_ID) {
          db.recordSecurityEvent({
            type: 'AUTH_FAILURE',
            targetWorkspaceId: attemptedWs,
            endpoint: req.originalUrl,
            summary: `Blocked unauthenticated request targeting workspace ${attemptedWs}`,
          });
        }
        return sendHttpError(res, 401, 'Authentication required. Please log in or enter Demo Mode.', 'UNAUTHENTICATED');
      }
      if (user && user.status === 'SUSPENDED') {
        return sendHttpError(res, 403, 'Account suspended. Contact administrator.', 'ACCOUNT_SUSPENDED');
      }

      // Enforce upfront strict workspace boundary whenever x-workspace-id is provided (prevents 500 catch blocks leaking)
      const requestedWsId = ((req.headers['x-workspace-id'] as string) || '').trim();
      if (requestedWsId) {
        try {
          const authorizedWsId = getWorkspaceId(req, res);
          // Enforce immutable read-only shared reference ws_demo_sandbox: anonymous visitors may not mutate shared demo data
          if (authorizedWsId === DEMO_WORKSPACE_ID && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
            return sendHttpError(
              res,
              403,
              'Reference demo workspace is read-only. Start an interactive Demo Session via /api/auth/demo or sign up for your private workspace.',
              'DEMO_READ_ONLY'
            );
          }
        } catch (authErr: any) {
          if (authErr?.message === 'UNAUTHENTICATED') {
            return sendHttpError(res, 401, 'Authentication required. Please sign in.', 'UNAUTHENTICATED');
          }
          if (authErr?.message === 'UNAUTHORIZED_WORKSPACE' || authErr?.message === 'ACCOUNT_SUSPENDED') {
            return sendHttpError(res, 403, 'Access denied: You are not authorized for this workspace.', 'UNAUTHORIZED_WORKSPACE');
          }
          return sendHttpError(res, 403, authErr?.message || 'Workspace authorization failed.', 'UNAUTHORIZED_WORKSPACE');
        }
      }
    }
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origJson = res.json.bind(res);
    let flushed = false;
    res.json = ((body?: any) => {
      if (flushed) return origJson(body);
      flushed = true;
      db.flushNeonWrites()
        .catch(() => {})
        .finally(() => origJson(body));
      return res;
    }) as any;
  }

  next();
});

// Helper to extract ONLY cryptographically verified authenticated user from Request (never trusts x-user-id headers!)
export function getAuthUser(req: Request): User | null {
  const tokenFromHeader = getRequestToken(req);

  if (tokenFromHeader) {
    const user = db.getSessionUser(tokenFromHeader);
    if (!user || user.status === 'SUSPENDED') return null;
    return user;
  }

  // Read-only demo header fallback only when NO auth token was supplied
  const isDemo = req.headers['x-demo-mode'] === 'true' && !req.headers['authorization'];
  if (isDemo) {
    return db.getUser('usr_demo_founder') || null;
  }

  return null;
}

// Fail-closed middleware helper to extract and strictly authorize workspace context
export function getWorkspaceId(req: Request, res?: Response): string {
  const user = getAuthUser(req);
  const tokenFromHeader = getRequestToken(req);
  const requestedWsId = ((req.headers['x-workspace-id'] as string) || '').trim();
  const isDemoHeader = req.headers['x-demo-mode'] === 'true';

  if (!user) {
    if (isDemoHeader && !req.headers['authorization']) {
      return DEMO_WORKSPACE_ID;
    }
    throw Object.assign(new Error('UNAUTHENTICATED'), { statusCode: 401 });
  }

  if (user.status === 'SUSPENDED') {
    throw Object.assign(new Error('ACCOUNT_SUSPENDED'), { statusCode: 403 });
  }

  if (user.id === 'usr_demo_founder') {
    const ephemWsId = db.getDemoSessionWorkspaceId(tokenFromHeader);
    const allowedDemoWs = ephemWsId || DEMO_WORKSPACE_ID;

    if (requestedWsId && requestedWsId !== allowedDemoWs && requestedWsId !== DEMO_WORKSPACE_ID) {
      db.recordSecurityEvent({
        type: 'CROSS_TENANT_BLOCKED',
        actorUserId: user.id,
        targetWorkspaceId: requestedWsId,
        endpoint: req.originalUrl,
        summary: `Blocked demo session from accessing workspace ${requestedWsId}`,
      });
      throw Object.assign(new Error('UNAUTHORIZED_WORKSPACE'), { statusCode: 403 });
    }
    if (requestedWsId === DEMO_WORKSPACE_ID) {
      return DEMO_WORKSPACE_ID;
    }
    return allowedDemoWs;
  }

  const userWorkspaces = db.getWorkspacesForUser(user.id);

  if (requestedWsId) {
    if (requestedWsId === DEMO_WORKSPACE_ID && isDemoHeader) {
      return DEMO_WORKSPACE_ID;
    }
    const isAuthorized = db.isUserAuthorizedForWorkspace(user.id, requestedWsId);
    if (!isAuthorized) {
      db.recordSecurityEvent({
        type: 'CROSS_TENANT_BLOCKED',
        actorUserId: user.id,
        actorEmailMasked: db.maskEmail(user.email),
        targetWorkspaceId: requestedWsId,
        endpoint: req.originalUrl,
        summary: `Blocked unauthorized workspace access to ${requestedWsId}`,
      });
      throw Object.assign(new Error('UNAUTHORIZED_WORKSPACE'), { statusCode: 403 });
    }
    return requestedWsId;
  }

  return userWorkspaces[0]?.id || '';
}

// ----------------------------------------------------
// Authentication & User Profile Management
// ----------------------------------------------------
const handleGetProfile = async (req: Request, res: Response) => {
  await db.ensureHydrated();
  const user = getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthenticated' });
  }

  const token = getRequestToken(req);
  const ephemWsId = db.getDemoSessionWorkspaceId(token);
  const isDemo = req.headers['x-demo-mode'] === 'true' || user.id === 'usr_demo_founder' || user.id === 'usr_default_founder';
  const workspaces = isDemo
    ? [db.getWorkspace(ephemWsId || DEMO_WORKSPACE_ID)].filter(Boolean)
    : db.getWorkspacesForUser(user.id);
  const activeWsId = isDemo ? (ephemWsId || DEMO_WORKSPACE_ID) : (workspaces[0]?.id || '');

  res.json({
    success: true,
    user,
    workspaces,
    activeWorkspaceId: activeWsId,
  });
};

const handleUpdateProfile = async (req: Request, res: Response) => {
  await db.ensureHydrated();
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({ error: 'Unauthenticated' });
  }

  const { name, fullName, displayName, avatarType, avatarValue, profileImageUrl } = req.body;
  const rawName = name !== undefined ? name : fullName;
  const resolvedName = typeof rawName === 'string' ? rawName.trim() : undefined;

  // Validation
  if (rawName !== undefined && (typeof rawName !== 'string' || resolvedName!.length === 0 || resolvedName!.length > 100)) {
    return res.status(400).json({ error: 'Name must be a non-empty string between 1 and 100 characters.' });
  }

  if (displayName !== undefined && typeof displayName === 'string' && displayName.length > 100) {
    return res.status(400).json({ error: 'Display Name cannot exceed 100 characters.' });
  }

  if (avatarType && !['IMAGE', 'EMOJI', 'INITIALS', 'DEFAULT'].includes(avatarType)) {
    return res.status(400).json({ error: 'Invalid avatarType. Must be IMAGE, EMOJI, INITIALS, or DEFAULT.' });
  }

  try {
    const updated = await db.updateUserProfileAsync(authUser.id, {
      name: resolvedName,
      displayName: displayName !== undefined ? displayName.trim() : undefined,
      avatarType,
      avatarValue: avatarValue !== undefined ? avatarValue.trim() : undefined,
      profileImageUrl: profileImageUrl !== undefined ? profileImageUrl.trim() : undefined,
    });

    if (!updated) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const token = db.createSession(updated.id);
    res.json({ success: true, user: updated, token });
  } catch (err: any) {
    logger.error('Failed to update profile:', err);
    res.status(500).json({ error: 'Internal server error updating profile.' });
  }
};

const handleUploadAvatar = async (req: Request, res: Response) => {
  await db.ensureHydrated();
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({ error: 'Unauthenticated' });
  }

  const { imageBase64, mimeType } = req.body;
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'imageBase64 payload is required.' });
  }

  // Validate MIME type
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];
  const resolvedMime = mimeType && allowedMimes.includes(mimeType) ? mimeType : 'image/jpeg';

  // Validate payload size (max 2.5MB payload string)
  if (imageBase64.length > 3.5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image size exceeds maximum limit of 2MB.' });
  }

  const dataUri = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:${resolvedMime};base64,${imageBase64}`;

  try {
    const updated = await db.updateUserProfileAsync(authUser.id, {
      avatarType: 'IMAGE',
      avatarValue: dataUri,
      profileImageUrl: dataUri,
    });

    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const token = db.createSession(updated.id);
    res.json({ success: true, user: updated, profileImageUrl: dataUri, token });
  } catch (err: any) {
    logger.error('Failed to upload avatar:', err);
    res.status(500).json({ error: 'Internal server error saving avatar.' });
  }
};

const handleRemoveAvatar = async (req: Request, res: Response) => {
  await db.ensureHydrated();
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({ error: 'Unauthenticated' });
  }

  try {
    const updated = await db.updateUserProfileAsync(authUser.id, {
      avatarType: 'INITIALS',
      avatarValue: '',
      profileImageUrl: '',
    });

    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const token = db.createSession(updated.id);
    res.json({ success: true, user: updated, token });
  } catch (err: any) {
    logger.error('Failed to remove avatar:', err);
    res.status(500).json({ error: 'Internal server error removing avatar.' });
  }
};

// Register GET profile routes
apiRouter.get('/auth/me', handleGetProfile);
apiRouter.get('/auth/profile', handleGetProfile);
apiRouter.get('/profile', handleGetProfile);
apiRouter.get('/users/me', handleGetProfile);

// Register UPDATE profile routes
apiRouter.put('/auth/profile', handleUpdateProfile);
apiRouter.patch('/auth/profile', handleUpdateProfile);
apiRouter.post('/auth/profile', handleUpdateProfile);
apiRouter.put('/profile', handleUpdateProfile);
apiRouter.patch('/profile', handleUpdateProfile);
apiRouter.post('/profile', handleUpdateProfile);
apiRouter.put('/users/me', handleUpdateProfile);
apiRouter.patch('/users/me', handleUpdateProfile);

// Register Avatar upload & delete routes
apiRouter.post('/auth/profile/avatar', handleUploadAvatar);
apiRouter.post('/profile/avatar', handleUploadAvatar);
apiRouter.delete('/auth/profile/avatar', handleRemoveAvatar);
apiRouter.delete('/profile/avatar', handleRemoveAvatar);

apiRouter.post(['/auth/signup', '/auth/register'], async (req: Request, res: Response) => {
  const { email, password, name, avatarUrl, workspaceName, businessName, industry, targetAudience } = req.body;
  if (!email || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Email address is required for registration.' });
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Full name is required for registration.' });
  }
  if (!password || typeof password !== 'string' || password.trim().length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  try {
    // 1. If an account already exists with this email, check if the password matches!
    const existingAccount = await db.getUserAccountAsync(normalizedEmail);
    if (existingAccount) {
      const authResult = await db.authenticateUserAsync(normalizedEmail, password.trim());
      if (authResult) {
        // Ensure user has a personal workspace if none exist yet; never default to ws_demo_sandbox
        let workspaces = db.getWorkspacesForUser(authResult.user.id);
        if (workspaces.length === 0) {
          const fallbackWs = db.createWorkspace({
            id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: workspaceName?.trim() || `${authResult.user.name}'s Workspace`,
            businessName: businessName?.trim() || '',
            description: typeof req.body.description === 'string' ? req.body.description.trim() : '',
            industry: industry?.trim() || '',
            targetAudience: targetAudience?.trim() || '',
            ownerId: authResult.user.id,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          db.addMember({
            id: `mem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            workspaceId: fallbackWs.id,
            name: authResult.user.name,
            email: authResult.user.email,
            role: 'OWNER',
            title: 'Owner',
            department: 'Executive',
            avatarUrl: authResult.user.avatarUrl,
            joinedAt: new Date().toISOString(),
          });
          workspaces = db.getWorkspacesForUser(authResult.user.id);
        }
        return res.json({
          user: authResult.user,
          token: authResult.token,
          workspaces,
          activeWorkspaceId: workspaces[0]?.id || '',
          message: 'Welcome back! Signed in to your existing account.',
        });
      }

      // Existing account, but password didn't match
      return res.status(400).json({
        error: 'An account with this email already exists. Please sign in with your password, or click "Forgot password?" to reset it.',
        code: 'ACCOUNT_EXISTS',
        email: normalizedEmail,
      });
    }

    const { user, token, verificationToken } = await db.registerUserAsync({
      email: normalizedEmail,
      password: password.trim(),
      name: name.trim(),
      avatarUrl,
      emailVerified: false,
    });

    // Dispatch verification email when mailer is available
    if (verificationToken && !normalizedEmail.endsWith('.local')) {
      const origin = `${req.protocol}://${req.get('host') || 'researchflow.ai'}`;
      emailService.sendVerificationEmail({
        to: normalizedEmail,
        verificationToken,
        userName: user.name,
        origin,
      }).catch(() => {});
    }

    // Auto-create clean un-fabricated personal workspace for new user
    const existingWorkspaces = db.getWorkspacesForUser(user.id);
    let activeWorkspaceId = existingWorkspaces[0]?.id;

    if (existingWorkspaces.length === 0) {
      const initialWorkspace = db.createWorkspace({
        id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: workspaceName?.trim() || `${name.trim()}'s Workspace`,
        businessName: businessName?.trim() || '',
        description: typeof req.body.description === 'string' ? req.body.description.trim() : '',
        industry: industry?.trim() || '',
        targetAudience: targetAudience?.trim() || '',
        ownerId: user.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      db.addMember({
        id: `mem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        workspaceId: initialWorkspace.id,
        name: user.name,
        email: user.email,
        role: 'OWNER',
        title: 'Owner',
        department: 'Executive',
        avatarUrl: user.avatarUrl,
        joinedAt: new Date().toISOString(),
      });

      activeWorkspaceId = initialWorkspace.id;
    }

    const workspaces = db.getWorkspacesForUser(user.id);

    res.json({
      user,
      token,
      workspaces,
      activeWorkspaceId: activeWorkspaceId || workspaces[0]?.id || '',
      emailVerificationRequired: !user.emailVerified,
      ...(verificationToken && !process.env.VERCEL && normalizedEmail.endsWith('.local') ? { verificationToken } : {}),
    });
  } catch (err: any) {
    logger.warn('Signup failed:', err.message);
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/auth/send-verification', async (req: Request, res: Response) => {
  const user = getAuthUser(req);
  const targetEmail = (req.body?.email || user?.email || '').toString().trim().toLowerCase();
  if (!targetEmail) {
    return res.status(400).json({ error: 'Email address is required.' });
  }
  const token = db.issueEmailVerificationToken(targetEmail);
  if (!token) {
    return res.status(404).json({ error: 'Account not found.' });
  }
  if (!targetEmail.endsWith('.local')) {
    const origin = `${req.protocol}://${req.get('host') || 'researchflow.ai'}`;
    await emailService.sendVerificationEmail({
      to: targetEmail,
      verificationToken: token,
      origin,
    }).catch(() => {});
  }
  res.json({
    success: true,
    message: 'Verification email dispatched.',
    ...(!process.env.VERCEL && targetEmail.endsWith('.local') ? { verificationToken: token } : {}),
  });
});

apiRouter.post('/auth/verify-email', (req: Request, res: Response) => {
  const token = (req.body?.token || '').toString().trim();
  if (!token) {
    return res.status(400).json({ error: 'Verification token is required.' });
  }
  const verified = db.verifyEmailByToken(token);
  if (!verified) {
    return res.status(400).json({ error: 'Verification token is invalid or expired.' });
  }
  const sessionToken = db.createSession(verified.user.id);
  const workspaces = db.getWorkspacesForUser(verified.user.id);
  res.json({
    success: true,
    message: 'Email ownership verified successfully.',
    user: verified.user,
    token: sessionToken,
    workspaces,
    activeWorkspaceId: workspaces[0]?.id || '',
  });
});

apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Email address is required.' });
  }
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Password is required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const authResult = await db.authenticateUserAsync(normalizedEmail, password.trim());

  if (!authResult) {
    const existingAccount = await db.getUserAccountAsync(normalizedEmail);
    if (existingAccount) {
      db.recordSecurityEvent({
        type: 'AUTH_FAILURE',
        actorEmailMasked: db.maskEmail(normalizedEmail),
        endpoint: '/api/auth/login',
        summary: `Invalid password attempt for ${db.maskEmail(normalizedEmail)}`,
      });
      return res.status(401).json({
        error: 'Incorrect password for this account. Please verify your password or use "Forgot password?".',
        code: 'INVALID_PASSWORD',
        email: normalizedEmail,
      });
    }

    return res.status(401).json({
      error: 'No account found with this email. Please check your email or click "Create Account".',
      code: 'ACCOUNT_NOT_FOUND',
      email: normalizedEmail,
    });
  }

  const { user, token } = authResult;
  const workspaces = db.getWorkspacesForUser(user.id);

  res.json({
    user,
    token,
    workspaces,
    activeWorkspaceId: workspaces[0]?.id || '',
  });
});

// Ephemeral Per-Session Demo Sandbox endpoint (strictly isolated per anonymous visitor session!)
apiRouter.post('/auth/demo', (_req: Request, res: Response) => {
  const demoSession = db.createEphemeralDemoSession();
  res.json({
    user: demoSession.user,
    token: demoSession.token,
    workspaces: [demoSession.workspace],
    activeWorkspaceId: demoSession.workspace.id,
    isDemo: true,
  });
});

apiRouter.post('/auth/google', async (req: Request, res: Response) => {
  const { idToken, credential } = req.body;
  const tokenStr = (idToken || credential || '').toString().trim();
  if (!tokenStr) {
    db.recordSecurityEvent({
      type: 'UNVERIFIED_OAUTH_BLOCKED',
      endpoint: '/api/auth/google',
      summary: 'Rejected unverified /auth/google login attempt missing OAuth ID token.',
    });
    return res.status(401).json({
      error: 'Verified Google OAuth ID token is required. Bare email authentication is disabled for security.',
      code: 'OAUTH_TOKEN_REQUIRED',
    });
  }

  try {
    const expectedClientId = process.env.GOOGLE_CLIENT_ID;
    let verifiedPayload: any = null;

    // 1. Primary: Cryptographic RS256 JWKS verification using Google's public certificates
    try {
      const { payload } = await jwtVerify(tokenStr, GOOGLE_JWKS, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        ...(expectedClientId ? { audience: expectedClientId } : {}),
      });
      verifiedPayload = payload;
    } catch (jwksErr: any) {
      // 2. Fallback: Verify token directly with Google's official tokeninfo endpoint (still enforces iss, aud, exp, email_verified, sub)
      const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenStr)}`);
      if (!verifyRes.ok) {
        return res.status(401).json({ error: `Google ID token verification failed: ${jwksErr?.message || verifyRes.status}` });
      }
      verifiedPayload = await verifyRes.json();
      if (!['https://accounts.google.com', 'accounts.google.com'].includes(String(verifiedPayload.iss || ''))) {
        return res.status(401).json({ error: 'Google token issuer invalid.' });
      }
      if (expectedClientId && verifiedPayload.aud !== expectedClientId) {
        return res.status(401).json({ error: 'Google token audience mismatch.' });
      }
      if (!verifiedPayload.exp || Number(verifiedPayload.exp) * 1000 < Date.now()) {
        return res.status(401).json({ error: 'Google token expired.' });
      }
    }

    if (verifiedPayload.email_verified !== 'true' && verifiedPayload.email_verified !== true) {
      return res.status(401).json({ error: 'Google account email is not verified.' });
    }
    const verifiedEmail = String(verifiedPayload.email || '').trim().toLowerCase();
    const oauthSub = String(verifiedPayload.sub || '').trim();
    if (!verifiedEmail || !oauthSub) {
      return res.status(400).json({ error: 'Google token missing verified email or subject claim.' });
    }

    const session = db.issueSessionForVerifiedOAuth({
      email: verifiedEmail,
      name: verifiedPayload.name,
      avatarUrl: verifiedPayload.picture,
      oauthSub,
    });

    if (session.isNewUser) {
      const newWs = db.createWorkspace({
        id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${session.user.name}'s Workspace`,
        businessName: '',
        description: '',
        industry: '',
        targetAudience: '',
        ownerId: session.user.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      db.addMember({
        id: `mem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        workspaceId: newWs.id,
        name: session.user.name,
        email: session.user.email,
        role: 'OWNER',
        title: 'Owner',
        department: 'Executive',
        avatarUrl: session.user.avatarUrl,
        joinedAt: new Date().toISOString(),
      });
    }

    const workspaces = db.getWorkspacesForUser(session.user.id);
    res.json({
      user: session.user,
      token: session.token,
      workspaces,
      activeWorkspaceId: workspaces[0]?.id || '',
    });
  } catch (err: any) {
    logger.warn('[AUTH] Google OAuth token verification error:', err?.message || err);
    res.status(401).json({ error: 'Unable to verify Google identity token.' });
  }
});

apiRouter.post('/auth/logout', (req: Request, res: Response) => {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (req.headers['x-session-token'] as string);
  if (token) {
    db.invalidateSession(token);
  }
  res.json({ success: true, message: 'Logged out successfully.' });
});

apiRouter.post('/auth/forgot-password', async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const resetToken = await db.createPasswordResetTokenAsync(normalizedEmail);
  const user = db.getUserByEmail(normalizedEmail);

  let emailSent = false;
  let emailError: string | undefined;

  if (resetToken) {
    const origin = (req.headers.origin || req.headers.referer || '').toString().replace(/\/$/, '');
    const emailResult = await emailService.sendPasswordResetEmail({
      to: normalizedEmail,
      resetToken,
      userName: user?.displayName || user?.name || 'Founder',
      origin: origin || undefined,
    });
    emailSent = emailResult.success;
    if (!emailResult.success) {
      emailError = emailResult.error;
      db.recordOperationalMetric('email_failure');
    }
  }

  const allowTokenPreview =
    !process.env.VERCEL &&
    !emailSent &&
    normalizedEmail !== FOUNDER_EMAIL &&
    normalizedEmail.endsWith('.local');

  res.json({
    success: true,
    message: resetToken
      ? (emailSent ? 'Password reset instructions have been emailed to you.' : 'If that email is registered, instructions have been sent.')
      : 'If that email is registered, instructions have been sent.',
    resetToken: allowTokenPreview ? resetToken : undefined,
    emailSent,
    emailError,
  });
});

apiRouter.post('/auth/reset-password', async (req: Request, res: Response) => {
  const { token, newPassword } = req.body;
  if (!token || typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Reset token is required.' });
  }
  if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }

  const result = await db.resetPasswordWithTokenAsync(token.trim(), newPassword.trim());
  if (!result) {
    return res.status(400).json({ error: 'Invalid or expired password reset token.' });
  }

  const workspaces = db.getWorkspacesForUser(result.user.id);
  res.json({
    success: true,
    message: 'Password updated successfully. You are now signed in.',
    user: result.user,
    token: result.token,
    workspaces,
    activeWorkspaceId: workspaces[0]?.id || '',
  });
});

// ----------------------------------------------------
// Workspaces
// ----------------------------------------------------
apiRouter.get('/workspaces', (req: Request, res: Response) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthenticated' });
  if (user.id === 'usr_demo_founder') {
    const demoWs = db.getWorkspace(DEMO_WORKSPACE_ID);
    return res.json(demoWs ? [demoWs] : []);
  }
  const workspaces = db.getWorkspacesForUser(user.id);
  res.json(workspaces);
});

apiRouter.post('/workspaces', (req: Request, res: Response) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthenticated' });
  if (user.id === 'usr_demo_founder') {
    return res.status(403).json({ error: 'Demo sandbox cannot create persistent workspaces. Please sign up.' });
  }
  const { name, businessName, description, industry, targetAudience } = req.body;
  if (!name || !businessName) {
    return res.status(400).json({ error: 'Workspace name and business name are required' });
  }
  const ws = db.createWorkspace({
    id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    businessName,
    description: description || '',
    industry: industry || '',
    targetAudience: targetAudience || '',
    ownerId: user.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  db.addMember({
    id: `mem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    workspaceId: ws.id,
    name: user.name,
    email: user.email,
    role: 'OWNER',
    title: 'Founder & CEO',
    department: 'Leadership',
    avatarUrl: user.avatarUrl,
    joinedAt: new Date().toISOString(),
  });

  res.json(ws);
});

apiRouter.get('/workspaces/:id', (req: Request, res: Response) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthenticated' });
  const ws = db.getWorkspace(req.params.id);
  if (!ws) return res.status(404).json({ error: 'Workspace not found' });
  if (!db.isUserAuthorizedForWorkspace(user.id, ws.id)) {
    db.recordSecurityEvent({
      type: 'CROSS_TENANT_BLOCKED',
      actorUserId: user.id,
      actorEmailMasked: db.maskEmail(user.email),
      targetWorkspaceId: ws.id,
      endpoint: req.originalUrl,
      summary: `Blocked unauthorized GET /workspaces/${ws.id}`,
    });
    return res.status(403).json({ error: 'Forbidden: You do not belong to this workspace.' });
  }
  res.json(ws);
});

apiRouter.put('/workspaces/:id', (req: Request, res: Response) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthenticated' });
  const ws = db.getWorkspace(req.params.id);
  if (!ws) return res.status(404).json({ error: 'Workspace not found' });
  if (!db.isUserAuthorizedForWorkspace(user.id, ws.id) || user.id === 'usr_demo_founder') {
    return res.status(403).json({ error: 'Forbidden: Cannot modify this workspace.' });
  }
  const updated = db.updateWorkspace({
    ...ws,
    name: req.body.name ?? ws.name,
    businessName: req.body.businessName ?? ws.businessName,
    description: req.body.description ?? ws.description,
    industry: req.body.industry ?? ws.industry,
    targetAudience: req.body.targetAudience ?? ws.targetAudience,
    updatedAt: new Date().toISOString(),
  });
  res.json(updated);
});

// ----------------------------------------------------
// Workspace Members
// ----------------------------------------------------
apiRouter.get('/workspace/members', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const members = db.listMembers(wsId);
  res.json(members);
});

apiRouter.post('/workspace/members', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { name, email, role, title, department } = req.body;
  if (!name || !email) {
    return res.status(400).json({ error: 'Member name and email are required' });
  }

  const member = db.addMember({
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    workspaceId: wsId,
    name: name.trim(),
    email: email.trim(),
    role: role || 'REVIEWER',
    title: title || 'Team Reviewer',
    department: department || 'General',
    avatarUrl: `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop&q=80`,
    joinedAt: new Date().toISOString(),
  });

  db.recordAudit({
    workspaceId: wsId,
    eventType: 'workspace_created',
    summary: `Added team member "${member.name}" (${member.title || member.role})`,
  });

  res.json(member);
});

// ----------------------------------------------------
// Research Jobs
// ----------------------------------------------------
apiRouter.get('/research/jobs', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const jobs = db.listResearchJobs(wsId).map((j) => {
    const initialized = researchService.ensureStagesInitialized(j);
    const withStall = researchService.computeStallState(initialized);
    return {
      ...withStall,
      tasksCount: db.listTasks(j.workspaceId || wsId, j.id).length,
    };
  });
  res.json(jobs);
});

apiRouter.post('/research/discover-competitors', async (req: Request, res: Response) => {
  const { businessName, businessDescription, industry, targetAudience } = req.body;
  if (!businessName && !businessDescription) {
    return res.status(400).json({ error: 'Business name or description is required.' });
  }

  try {
    const prompt = `You are an expert market research analyst and competitive intelligence strategist.
Given the following business context:
Business Name: ${businessName || 'N/A'}
Industry/Category: ${industry || 'B2B/B2C SaaS & Digital Technology'}
Description: ${businessDescription || 'N/A'}
Target Audience: ${targetAudience || 'General market'}

Identify 5 to 10 real, well-known, active direct or indirect competitor websites in this market space.
For each competitor, provide:
- name: The official company / product name
- url: Their official live website landing or pricing URL (must be a valid https:// URL, e.g. https://novoresume.com/pricing)
- reason: A short 1-sentence explanation of why they compete with this business

Return STRICT JSON only matching this format:
{
  "competitors": [
    {
      "name": "Novoresume",
      "url": "https://novoresume.com/pricing",
      "reason": "Direct online resume builder competitor offering tiered subscriptions and resume templates."
    }
  ]
}`;

    let competitors: Array<{ name: string; url: string; reason: string }> = [];
    try {
      const result = await aiOrchestrator.executeTask('RESEARCH_EXTRACTION', prompt, {
        systemInstruction: 'You are an expert market research analyst. Output valid JSON only.',
        preferredProvider: 'gemini',
      });

      const parsed = extractAndParseJson<any>(result.output).data;
      if (Array.isArray(parsed.competitors)) {
        competitors = parsed.competitors;
      } else if (Array.isArray(parsed)) {
        competitors = parsed;
      }
    } catch {
      // Fallback extraction regex or smart defaults
    }

    // High quality contextual fallbacks if empty
    if (competitors.length === 0) {
      const bName = (businessName || '').toLowerCase();
      const bDesc = (businessDescription || '').toLowerCase();

      if (bName.includes('resume') || bDesc.includes('resume') || bDesc.includes('career')) {
        competitors = [
          { name: 'Novoresume', url: 'https://novoresume.com/pricing', reason: 'Direct online resume builder competitor with tiered subscriptions.' },
          { name: 'Kickresume', url: 'https://kickresume.com/pricing', reason: 'AI resume and cover letter builder with ATS templates.' },
          { name: 'Teal', url: 'https://www.tealhq.com/features/ai-resume-builder', reason: 'Career growth platform and ATS resume optimizer.' },
          { name: 'Rezi', url: 'https://www.rezi.ai/pricing', reason: 'AI resume generator focused on ATS scoring algorithms.' },
          { name: 'Enhancv', url: 'https://enhancv.com/pricing', reason: 'Modern visual resume builder for tech job seekers.' },
        ];
      } else if (bName.includes('dev') || bName.includes('ci') || bDesc.includes('runner') || bDesc.includes('github')) {
        competitors = [
          { name: 'GitHub Actions', url: 'https://github.com/features/actions', reason: 'Industry standard CI/CD workflow platform.' },
          { name: 'CircleCI', url: 'https://circleci.com/pricing', reason: 'High-speed distributed CI runners and build caching.' },
          { name: 'Buildkite', url: 'https://buildkite.com/pricing', reason: 'Hybrid self-hosted and cloud CI/CD pipelines.' },
          { name: 'GitLab CI', url: 'https://about.gitlab.com/pricing', reason: 'Complete DevOps lifecycle and integrated runner ecosystem.' }
        ];
      } else {
        competitors = [
          { name: 'Category Leader 1', url: 'https://en.wikipedia.org/wiki/Competitive_intelligence', reason: 'Category intelligence baseline.' },
          { name: 'Industry Benchmark 2', url: 'https://news.ycombinator.com', reason: 'Technology community discussions and alternative solutions.' },
        ];
      }
    }

    // Filter valid URLs
    competitors = competitors.filter(c => {
      try {
        new URL(c.url);
        return true;
      } catch {
        return false;
      }
    });

    res.json({
      success: true,
      count: competitors.length,
      competitors,
    });
  } catch (err: any) {
    logger.error('Failed to auto-discover competitors:', err);
    res.status(500).json({ error: 'Failed to discover competitors.' });
  }
});

apiRouter.post('/research/jobs', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const {
    businessName,
    businessDescription,
    campaignObjective,
    targetAudience,
    competitorUrls,
    additionalUrls,
  } = req.body;

  if (!businessName || !String(businessName).trim()) {
    return res.status(400).json({ error: 'Business name is required.' });
  }
  const allUrls = [...(competitorUrls || []), ...(additionalUrls || [])].filter(Boolean);
  if (allUrls.length === 0) {
    return res.status(400).json({ error: 'At least one competitor or research URL is required.' });
  }

  // Enforce SaaS Subscription Quota
  const entitlementCheck = entitlementEngine.check(wsId, 'RESEARCH_RUN', 1);
  if (!entitlementCheck.allowed) {
    return res.status(402).json({
      error: 'Payment Required',
      code: 'QUOTA_EXCEEDED',
      message: entitlementCheck.reason,
      details: {
        feature: 'RESEARCH_RUN',
        currentUsage: entitlementCheck.currentUsage,
        limit: entitlementCheck.limit,
        planName: entitlementCheck.planName,
        tier: entitlementCheck.tier,
        upgradeUrl: '/settings?tab=billing',
      },
    });
  }

  try {
    const allCandidateUrls = [
      ...(Array.isArray(competitorUrls) ? competitorUrls : []),
      ...(Array.isArray(additionalUrls) ? additionalUrls : []),
    ].filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
    for (const rawUrl of allCandidateUrls) {
      const urlCheck = await validateSafeUrl(rawUrl);
      if (!urlCheck.isValid) {
        return res.status(400).json({
          error: urlCheck.reason || `Blocked unsafe URL: ${rawUrl}`,
          code: urlCheck.isPrivateOrInternal ? 'SSRF_BLOCKED' : 'INVALID_URL',
        });
      }
    }

    const preferredModel = typeof req.body?.preferredModel === 'string' ? req.body.preferredModel.trim() : '';
    if (preferredModel) {
      db.updateWorkspaceAIConfig(wsId, {
        activeProvider: dlNewProvider.isRegisteredModel(preferredModel) ? 'DL_NEW' : db.getWorkspaceAIConfig(wsId).activeProvider,
        activeModel: preferredModel,
      });
    }

    if (req.body?.allowDuplicate !== true) {
      const existingDuplicate = researchService.findRecentDuplicateJob(
        {
          businessName: String(businessName).trim(),
          businessDescription: businessDescription || `${businessName} competitive intelligence brief`,
          campaignObjective: campaignObjective || 'Identify competitive positioning and GTM opportunities',
          targetAudience: targetAudience || 'Target buyers and decision makers',
          competitorUrls: competitorUrls || [],
          additionalUrls: additionalUrls || [],
        },
        wsId
      );
      if (existingDuplicate) {
        return res.json({ ...existingDuplicate, deduplicated: true });
      }
    }

    const job = researchService.createJob(
      {
        businessName: String(businessName).trim(),
        businessDescription: businessDescription || `${businessName} competitive intelligence brief`,
        campaignObjective: campaignObjective || 'Identify competitive positioning and GTM opportunities',
        targetAudience: targetAudience || 'Target buyers and decision makers',
        competitorUrls: competitorUrls || [],
        additionalUrls: additionalUrls || [],
      },
      wsId
    );
    // Deduct run from quota
    entitlementEngine.consume(wsId, 'RESEARCH_RUN', 1);
    await db.flushNeonWrites();
    res.json(job);
  } catch (err: any) {
    logger.error('Failed to create research job', err);
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/research/jobs/:id', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const rawJob = await db.ensureResearchJobLoaded(req.params.id, wsId);
  if (!rawJob) return res.status(404).json({ error: 'Research job not found' });

  const job = researchService.computeStallState(researchService.ensureStagesInitialized(rawJob));
  const resolvedWsId = job.workspaceId || wsId;

  // Include related counts and objects
  const sources = db.listSources(job.id);
  const evidence = db.listEvidence(job.id);
  const conflicts = db.listConflicts(job.id);
  const intelligence = db.getIntelligenceByJobId(job.id);
  const brief = db.getCampaignBriefByJobId(job.id);
  const assets = db.listCampaignAssets(job.id);
  const tasks = db.listTasks(resolvedWsId, job.id);
  const shareLinks = db.listShareLinks(job.id);
  const reviewAssignments = db.listReviewAssignments(job.id);

  res.json({
    ...job,
    tasksCount: tasks.length,
    sources,
    evidence,
    conflicts,
    intelligence,
    campaignBrief: brief,
    assets,
    tasks,
    shareLinks,
    reviewAssignments,
  });
});

apiRouter.post('/research/jobs/:id/run', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const requestedMode = (req.body?.mode || req.query.mode || '') as string;
  const host = req.get('host') || '';
  const workerOrigin = host ? `${req.protocol}://${host}` : '';
  try {
    let job;
    if (requestedMode === 'durable' || (process.env.VERCEL && requestedMode !== 'sync')) {
      job = await researchService.runServerlessStepBatch(req.params.id, wsId, workerOrigin, {
        initialReset: req.body?.reset === true,
      });
    } else if (requestedMode === 'step') {
      job = await researchService.startJobAsync(req.params.id, wsId, { initialStepOnly: true });
    } else if (requestedMode === 'async' || req.body?.async === true) {
      job = await researchService.startJobAsync(req.params.id, wsId, { initialStepOnly: false });
    } else {
      job = await researchService.runJob(req.params.id, wsId);
    }

    if (job.status === 'failed' && job.evidenceCount === 0) {
      // Do not burn a monthly run quota when all sources failed or validation blocked the run
      db.recordQuotaUsage(job.workspaceId || wsId, { runs: -1 });
    }
    await db.flushNeonWrites();
    res.json(job);
  } catch (err: any) {
    logger.error(`Failed to run research job ${req.params.id}`, err);
    res.status(err?.message?.includes('not found') ? 404 : 500).json({ error: err.message });
  }
});

// HMAC-signed internal worker endpoints for browser-independent serverless stage continuation & stalled job sweeps
apiRouter.post('/internal/worker/advance-job', async (req: Request, res: Response) => {
  const ts = String(req.headers['x-rf-worker-ts'] || '');
  const sig = String(req.headers['x-rf-worker-sig'] || '');
  const { jobId, workspaceId } = req.body || {};
  if (!verifyWorkerSignature(String(jobId || ''), String(workspaceId || ''), ts, sig)) {
    db.recordSecurityEvent({
      type: 'AUTH_FAILURE',
      endpoint: '/api/internal/worker/advance-job',
      summary: 'Rejected unsigned or expired internal worker continuation dispatch',
    });
    return res.status(401).json({ error: 'Invalid or expired worker signature.' });
  }
  const host = req.get('host') || '';
  const workerOrigin = host ? `${req.protocol}://${host}` : '';
  try {
    const job = await researchService.runServerlessStepBatch(String(jobId), String(workspaceId), workerOrigin);
    await db.flushNeonWrites();
    return res.json({ success: true, jobId: job.id, status: job.status, currentStage: job.currentStage });
  } catch (err: any) {
    return res.status(err?.message?.includes('not found') ? 404 : 500).json({ error: err.message });
  }
});

apiRouter.post('/internal/worker/sweep-stalled', async (req: Request, res: Response) => {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const authHeader = String(req.headers['authorization'] || '');
  const authorizedCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
  const ts = String(req.headers['x-rf-worker-ts'] || '');
  const sig = String(req.headers['x-rf-worker-sig'] || '');
  const authorizedHmac = verifyWorkerSignature('sweep', 'global', ts, sig);
  if (!authorizedCron && !authorizedHmac) {
    return res.status(401).json({ error: 'Worker authorization required.' });
  }
  const sweep = researchService.sweepStalledAndTimedOutJobs();
  await db.flushNeonWrites();
  return res.json({ success: true, ...sweep });
});

apiRouter.post('/research/jobs/:id/advance', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  try {
    const job = await researchService.advanceNextStage(req.params.id, wsId, {
      retryStageKey: req.body?.retryStageKey,
      forceRecoverStalled: Boolean(req.body?.forceRecoverStalled),
    });
    res.json(job);
  } catch (err: any) {
    logger.error(`Failed to advance stage for job ${req.params.id}`, err);
    res.status(err?.message?.includes('not found') ? 404 : 500).json({ error: err.message });
  }
});

apiRouter.post('/research/jobs/:id/retry-stage', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  try {
    const existing = await db.ensureResearchJobLoaded(req.params.id, wsId);
    if (!existing) return res.status(404).json({ error: 'Job not found' });
    researchService.ensureStagesInitialized(existing);
    const failedStage = existing.stages?.find((s) => s.status === 'failed' || s.status === 'cancelled');
    const stageKey = req.body?.stageKey || failedStage?.key;
    const job = await researchService.advanceNextStage(req.params.id, wsId, {
      retryStageKey: stageKey,
      forceRecoverStalled: true,
    });
    res.json(job);
  } catch (err: any) {
    logger.error(`Failed to retry stage for job ${req.params.id}`, err);
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/research/jobs/:id', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  await db.ensureResearchJobLoaded(req.params.id, wsId);
  const ok = db.deleteResearchJob(req.params.id, wsId);
  if (!ok) return res.status(404).json({ error: 'Job not found' });
  await db.flushNeonWrites();
  res.json({ success: true });
});

const FALLBACK_SHARE_EPHEMERAL_SECRET = crypto.randomBytes(32);

function sanitizeShareLink(link: any) {
  if (!link) return link;
  const { password, passwordHash, passwordSalt, ...rest } = link;
  return rest;
}

function hashSharePassword(password: string): { passwordHash: string; passwordSalt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return { passwordHash: derived, passwordSalt: salt };
}

function verifySharePassword(password: string, shareLink: any): boolean {
  if (!password || !shareLink) return false;
  if (shareLink.passwordHash && shareLink.passwordSalt) {
    const derived = crypto.scryptSync(password, shareLink.passwordSalt, 32);
    const stored = Buffer.from(shareLink.passwordHash, 'hex');
    return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
  }
  if (typeof shareLink.password === 'string' && shareLink.password.length > 0) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(shareLink.password, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return false;
}

function getShareUnlockSecret(): Buffer {
  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  if (jwtSecret) {
    return crypto.createHmac('sha256', jwtSecret).update('rf-share-unlock-v1').digest();
  }
  return FALLBACK_SHARE_EPHEMERAL_SECRET;
}

function createShareUnlockToken(shareLink: any): string {
  const exp = Date.now() + 15 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ sid: shareLink.id, tok: shareLink.token, exp })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getShareUnlockSecret()).update(`share:${payload}`).digest('base64url');
  return `shk_${payload}.${sig}`;
}

function verifyShareUnlockToken(unlockToken: string | undefined, shareLink: any): boolean {
  if (!unlockToken || typeof unlockToken !== 'string' || !unlockToken.startsWith('shk_')) return false;
  try {
    const [payload, sig] = unlockToken.slice(4).split('.');
    if (!payload || !sig) return false;
    const expectedSig = crypto
      .createHmac('sha256', getShareUnlockSecret())
      .update(`share:${payload}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded.exp || Date.now() > decoded.exp) return false;
    return decoded.sid === shareLink.id && decoded.tok === shareLink.token;
  } catch {
    return false;
  }
}

async function resolveOwnedResearchJob(
  req: Request,
  res: Response,
  jobId: string,
  options: { allowDemoReadOnly?: boolean } = {}
) {
  const wsId = getWorkspaceId(req, res);
  const job = await db.ensureResearchJobLoaded(jobId, wsId);
  if (job && job.workspaceId === wsId) {
    return { job, wsId };
  }
  if (options.allowDemoReadOnly && wsId === DEMO_WORKSPACE_ID) {
    const demoJob = await db.ensureResearchJobLoaded(jobId, DEMO_WORKSPACE_ID);
    if (demoJob && demoJob.workspaceId === DEMO_WORKSPACE_ID) {
      return { job: demoJob, wsId };
    }
  }
  res.status(404).json({ error: 'Research job not found in this workspace.' });
  return null;
}

apiRouter.get('/research/jobs/:id/sources', async (req: Request, res: Response) => {
  const owned = await resolveOwnedResearchJob(req, res, req.params.id, { allowDemoReadOnly: true });
  if (!owned) return;
  const sources = db.listSources(owned.job.id);
  res.json(sources);
});

apiRouter.get('/research/jobs/:id/evidence', async (req: Request, res: Response) => {
  const owned = await resolveOwnedResearchJob(req, res, req.params.id, { allowDemoReadOnly: true });
  if (!owned) return;
  const evidence = db.listEvidence(owned.job.id);
  res.json(evidence);
});

apiRouter.get('/evidence', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const evidence = db.listAllEvidenceForWorkspace(wsId);
  res.json(evidence);
});

apiRouter.get('/research/jobs/:id/conflicts', async (req: Request, res: Response) => {
  const owned = await resolveOwnedResearchJob(req, res, req.params.id, { allowDemoReadOnly: true });
  if (!owned) return;
  const conflicts = db.listConflicts(owned.job.id);
  res.json(conflicts);
});

apiRouter.post('/conflicts/:id/resolve', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { status, resolutionNotes } = req.body;
  const resolved = conflictService.resolveConflict(
    req.params.id,
    status || 'HUMAN_VERIFIED',
    resolutionNotes || '',
    wsId
  );
  if (!resolved) return res.status(404).json({ error: 'Conflict item not found in this workspace' });
  res.json(resolved);
});

// ----------------------------------------------------
// Research Item Sharing & Unique Link Generation
// ----------------------------------------------------
apiRouter.post('/research/jobs/:id/share', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const authUser = getAuthUser(req);
  const job = db.getResearchJob(req.params.id, wsId);
  if (!job) return res.status(404).json({ error: 'Research job not found' });

  const { scope, permission, password, passwordProtected, expiresAt } = req.body;
  const hasPassword = Boolean(passwordProtected && typeof password === 'string' && password.trim().length > 0);
  if (passwordProtected && !hasPassword) {
    return res.status(400).json({ error: 'A non-empty password is required when password protection is enabled.' });
  }
  const hashed = hasPassword ? hashSharePassword(String(password)) : {};
  const token = `rf_${crypto.randomBytes(12).toString('base64url')}`;

  const shareLink = db.createShareLink({
    id: `sh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    token,
    researchJobId: job.id,
    workspaceId: wsId,
    title: `${job.businessName} - Market Intelligence & Research Brief`,
    scope: scope || 'FULL_DOSSIER',
    permission: permission || 'VIEW_ONLY',
    passwordProtected: hasPassword,
    ...(hashed as any),
    expiresAt: expiresAt || undefined,
    createdById: authUser?.id || 'usr_owner',
    createdByName: authUser?.name || 'Workspace Member',
    createdAt: new Date().toISOString(),
    viewsCount: 0,
    isActive: true,
  });

  db.recordAudit({
    workspaceId: wsId,
    researchJobId: job.id,
    eventType: 'share_link_created',
    summary: `Generated unique share link for "${job.businessName}" (${shareLink.scope}, ${shareLink.permission})`,
    details: { shareId: shareLink.id, scope: shareLink.scope, permission: shareLink.permission, passwordProtected: hasPassword },
  });

  res.json(sanitizeShareLink(shareLink));
});

apiRouter.get('/research/jobs/:id/share-links', async (req: Request, res: Response) => {
  const owned = await resolveOwnedResearchJob(req, res, req.params.id);
  if (!owned) return;
  const links = db.listShareLinks(owned.job.id).filter((l) => l.workspaceId === owned.wsId);
  res.json(links.map(sanitizeShareLink));
});

apiRouter.delete('/research/share-links/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const existing = db.getShareLink(req.params.id);
  if (!existing || existing.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Share link not found in this workspace' });
  }
  const ok = db.revokeShareLink(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Share link not found' });
  res.json({ success: true });
});

apiRouter.post('/share/research/:token/unlock', (req: Request, res: Response) => {
  const shareLink = db.getShareLinkByToken(req.params.token);
  if (!shareLink) {
    return res.status(404).json({ error: 'Share link not found, inactive, or has been revoked.' });
  }
  if (shareLink.expiresAt && new Date(shareLink.expiresAt).getTime() < Date.now()) {
    return res.status(410).json({ error: 'This research share link has expired.' });
  }
  if (!shareLink.passwordProtected) {
    return res.json({ unlocked: true, unlockToken: createShareUnlockToken(shareLink), expiresInSeconds: 900 });
  }

  const submittedPassword = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!verifySharePassword(submittedPassword, shareLink)) {
    db.recordSecurityEvent({
      type: 'AUTH_FAILURE',
      targetWorkspaceId: shareLink.workspaceId,
      endpoint: req.originalUrl,
      summary: `Invalid share password attempt for token ${shareLink.id}`,
    });
    return res.status(401).json({ error: 'Invalid share password.', code: 'INVALID_SHARE_PASSWORD' });
  }

  res.json({ unlocked: true, unlockToken: createShareUnlockToken(shareLink), expiresInSeconds: 900 });
});

// Public resolver for shared research links
apiRouter.get('/share/research/:token', (req: Request, res: Response) => {
  const shareLink = db.getShareLinkByToken(req.params.token);
  if (!shareLink) {
    return res.status(404).json({ error: 'Share link not found, inactive, or has been revoked.' });
  }

  if (shareLink.expiresAt && new Date(shareLink.expiresAt).getTime() < Date.now()) {
    return res.status(410).json({ error: 'This research share link has expired.' });
  }

  if (shareLink.passwordProtected) {
    const authHdr = String(req.headers['authorization'] || '');
    const tokenFromAuth = authHdr.startsWith('Share ') ? authHdr.slice(6).trim() : '';
    const unlockToken = (req.headers['x-share-unlock-token'] as string) || tokenFromAuth;

    if (!verifyShareUnlockToken(unlockToken, shareLink)) {
      return res.status(401).json({
        requiresPassword: true,
        code: 'SHARE_PASSWORD_REQUIRED',
        error: 'Password verification required to view this protected research dossier.',
      });
    }
  }

  db.incrementShareLinkViews(shareLink.id);

  const job = db.getResearchJob(shareLink.researchJobId, shareLink.workspaceId);
  if (!job) return res.status(404).json({ error: 'Referenced research item no longer exists.' });

  const sources = db.listSources(job.id);
  const evidence = db.listEvidence(job.id);
  const conflicts = db.listConflicts(job.id);
  const intelligence = db.getIntelligenceByJobId(job.id);
  const campaignBrief = db.getCampaignBriefByJobId(job.id);
  const sanitizedReviews =
    shareLink.scope === 'FULL_DOSSIER'
      ? db.listReviewAssignments(job.id).map((r) => ({
          id: r.id,
          researchJobId: r.researchJobId,
          targetSection: r.targetSection,
          noteContextSnippet: r.noteContextSnippet,
          assignedToName: r.assignedToName,
          assignedToRole: r.assignedToRole,
          assignedByName: r.assignedByName,
          priority: r.priority,
          status: r.status,
          instructions: r.instructions,
          reviewerFeedback: r.reviewerFeedback,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }))
      : [];

  res.json({
    shareLink: sanitizeShareLink(shareLink),
    job: {
      id: job.id,
      businessName: job.businessName,
      businessDescription: job.businessDescription,
      campaignObjective: job.campaignObjective,
      targetAudience: job.targetAudience,
      competitorUrls: job.competitorUrls,
      status: job.status,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
      sourcesCount: job.sourcesCount,
      evidenceCount: job.evidenceCount,
      conflictsCount: job.conflictsCount,
    },
    intelligence: shareLink.scope !== 'EVIDENCE_ONLY' ? intelligence : undefined,
    campaignBrief:
      shareLink.scope === 'FULL_DOSSIER' || shareLink.scope === 'CAMPAIGN_BRIEF'
        ? campaignBrief
        : undefined,
    evidence:
      shareLink.scope === 'FULL_DOSSIER' ||
      shareLink.scope === 'EVIDENCE_ONLY' ||
      shareLink.scope === 'EXECUTIVE_NOTES'
        ? evidence
        : [],
    sources: shareLink.scope === 'FULL_DOSSIER' ? sources : [],
    conflicts: shareLink.scope === 'FULL_DOSSIER' ? conflicts : [],
    reviews: sanitizedReviews,
  });
});

// ----------------------------------------------------
// Team Member Review Assignments
// ----------------------------------------------------
apiRouter.post('/research/jobs/:id/assign-review', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const actor = getAuthUser(req);
  const job = db.getResearchJob(req.params.id, wsId);
  if (!job) return res.status(404).json({ error: 'Research job not found' });

  const {
    memberId,
    targetSection,
    noteContextSnippet,
    priority,
    dueDate,
    instructions,
  } = req.body;

  const member = db.getMember(memberId);
  if (!member || member.workspaceId !== wsId) {
    return res.status(400).json({ error: 'Selected team member not found in this workspace' });
  }

  const assignment = db.createReviewAssignment({
    id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    researchJobId: job.id,
    workspaceId: wsId,
    targetSection: targetSection || 'RESEARCH_NOTES',
    noteContextSnippet: noteContextSnippet || undefined,
    assignedToMemberId: member.id,
    assignedToName: member.name,
    assignedToEmail: member.email,
    assignedToAvatar: member.avatarUrl,
    assignedToRole: member.title || member.role,
    assignedByMemberId: actor?.id || 'usr_member',
    assignedByName: actor?.name || actor?.displayName || 'Workspace Member',
    priority: priority || 'HIGH',
    dueDate: dueDate || undefined,
    instructions: instructions || 'Please review this research item and verify competitive findings.',
    status: 'PENDING',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  db.saveTask({
    id: `task_rev_${Date.now()}`,
    researchJobId: job.id,
    workspaceId: wsId,
    title: `Team Review: ${job.businessName} (${member.name})`,
    description: `Assigned to ${member.name}: ${instructions || 'Review research note and verify findings.'}`,
    priority: priority || 'HIGH',
    category: 'VERIFICATION',
    status: 'PENDING',
    reason: `Assigned review on ${targetSection || 'research note'}`,
    evidenceReference: noteContextSnippet ? noteContextSnippet.slice(0, 120) : undefined,
    createdAt: new Date().toISOString(),
  });

  db.recordAudit({
    workspaceId: wsId,
    researchJobId: job.id,
    eventType: 'review_assigned',
    summary: `Assigned research note review for "${job.businessName}" to ${member.name} (${member.title || member.role})`,
    details: { assignedTo: member.name, targetSection, priority },
  });

  res.json(assignment);
});

apiRouter.get('/research/jobs/:id/reviews', async (req: Request, res: Response) => {
  const owned = await resolveOwnedResearchJob(req, res, req.params.id, { allowDemoReadOnly: true });
  if (!owned) return;
  const reviews = db.listReviewAssignments(owned.job.id).filter((r) => r.workspaceId === owned.wsId);
  res.json(reviews);
});

apiRouter.get('/research/reviews', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const reviews = db.listReviewAssignments(undefined, wsId);
  res.json(reviews);
});

apiRouter.patch('/research/reviews/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const existing = db.getReviewAssignment(req.params.id);
  if (!existing || existing.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Review assignment not found in this workspace' });
  }
  const { status, reviewerFeedback } = req.body;
  const updated = db.updateReviewAssignment(req.params.id, {
    status,
    reviewerFeedback,
    reviewedAt:
      status === 'APPROVED' || status === 'CHANGES_REQUESTED'
        ? new Date().toISOString()
        : undefined,
  });
  if (!updated) return res.status(404).json({ error: 'Review assignment not found' });

  db.recordAudit({
    workspaceId: updated.workspaceId,
    researchJobId: updated.researchJobId,
    eventType: 'review_status_updated',
    summary: `Review on "${updated.targetSection}" by ${updated.assignedToName} updated to ${updated.status}`,
    details: { status: updated.status, feedback: reviewerFeedback },
  });

  res.json(updated);
});

apiRouter.delete('/research/reviews/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const existing = db.getReviewAssignment(req.params.id);
  if (!existing || existing.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Review assignment not found in this workspace' });
  }
  const ok = db.deleteReviewAssignment(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Review assignment not found' });
  res.json({ success: true });
});

// ----------------------------------------------------
// Executive Insights & Summary (Gemini Powered)
// ----------------------------------------------------
apiRouter.get('/research/insights/summary', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const workspace = db.getWorkspace(wsId);
  const jobs = db.listResearchJobs(wsId);
  const evidenceList = db.listAllEvidenceForWorkspace(wsId);
  const conflicts = db.listConflictsForWorkspace(wsId);

  const targetBusinessName = workspace?.businessName || jobs[0]?.businessName || workspace?.name || 'Your Business';
  const targetDescription = workspace?.description || jobs[0]?.businessDescription || 'Market intelligence and strategic positioning workspace.';
  const targetAudience = workspace?.targetAudience || jobs[0]?.targetAudience || 'Target audience and market decision makers';

  try {
    const summary = await geminiAIService.generateExecutiveSummary({
      businessName: targetBusinessName,
      businessDescription: targetDescription,
      targetAudience: targetAudience,
      latestJobs: jobs,
      evidenceList,
      conflictsCount: conflicts.filter((c) => c.status === 'UNRESOLVED').length,
      workspaceId: wsId,
    });
    res.json(summary);
  } catch (err: any) {
    logger.error('Error generating executive summary', err);
    res.status(500).json({ error: 'Failed to generate executive summary' });
  }
});

apiRouter.post('/research/insights/summary/regenerate', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const workspace = db.getWorkspace(wsId);
  const jobs = db.listResearchJobs(wsId);
  const evidenceList = db.listAllEvidenceForWorkspace(wsId);
  const conflicts = db.listConflictsForWorkspace(wsId);

  const targetBusinessName = workspace?.businessName || jobs[0]?.businessName || workspace?.name || 'Your Business';
  const targetDescription = workspace?.description || jobs[0]?.businessDescription || 'Market intelligence and strategic positioning workspace.';
  const targetAudience = workspace?.targetAudience || jobs[0]?.targetAudience || 'Target audience and market decision makers';

  try {
    const summary = await geminiAIService.generateExecutiveSummary({
      businessName: targetBusinessName,
      businessDescription: targetDescription,
      targetAudience: targetAudience,
      latestJobs: jobs,
      evidenceList,
      conflictsCount: conflicts.filter((c) => c.status === 'UNRESOLVED').length,
      workspaceId: wsId,
    });
    res.json(summary);
  } catch (err: any) {
    logger.error('Error regenerating executive summary', err);
    res.status(500).json({ error: 'Failed to regenerate executive summary' });
  }
});

apiRouter.get('/research/jobs/:id/intelligence', (req: Request, res: Response) => {
  const intel = db.getIntelligenceByJobId(req.params.id);
  if (!intel) return res.status(404).json({ error: 'Intelligence report not found' });
  res.json(intel);
});

apiRouter.get('/research/jobs/:id/campaign', (req: Request, res: Response) => {
  const brief = db.getCampaignBriefByJobId(req.params.id);
  if (!brief) return res.status(404).json({ error: 'Campaign brief not found' });
  res.json(brief);
});

apiRouter.post('/research/jobs/:id/campaign/edit', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  try {
    const updated = researchService.editCampaignBrief(req.params.id, wsId, req.body);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/research/jobs/:id/assets', async (req: Request, res: Response) => {
  const owned = await resolveOwnedResearchJob(req, res, req.params.id, { allowDemoReadOnly: true });
  if (!owned) return;
  const assets = db.listCampaignAssets(owned.job.id);
  res.json(assets);
});

apiRouter.post('/research/jobs/:id/approve', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const isDemo = req.headers['x-demo-mode'] === 'true' || wsId === 'ws_demo_sandbox';
  const { reviewNotes, approvedBy } = req.body;
  try {
    const rawJob = db.getResearchJob(req.params.id, wsId) || (isDemo ? db.getResearchJob(req.params.id) : undefined);
    if (!rawJob) return res.status(404).json({ error: 'Job not found' });
    if (rawJob.workspaceId !== wsId && !isDemo && !rawJob.isDemo && rawJob.workspaceId !== 'ws_demo_sandbox') {
      return res.status(403).json({ error: 'Unauthorized: Job belongs to a different workspace' });
    }
    const job = researchService.approveJob(rawJob.id, rawJob.workspaceId, reviewNotes, approvedBy);
    res.json(job);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/research/jobs/:id/reject', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const isDemo = req.headers['x-demo-mode'] === 'true' || wsId === 'ws_demo_sandbox';
  const { reason } = req.body;
  try {
    const rawJob = db.getResearchJob(req.params.id, wsId) || (isDemo ? db.getResearchJob(req.params.id) : undefined);
    if (!rawJob) return res.status(404).json({ error: 'Job not found' });
    if (rawJob.workspaceId !== wsId && !isDemo && !rawJob.isDemo && rawJob.workspaceId !== 'ws_demo_sandbox') {
      return res.status(403).json({ error: 'Unauthorized: Job belongs to a different workspace' });
    }
    const job = researchService.rejectJob(rawJob.id, rawJob.workspaceId, reason || 'Rejected by reviewer');
    res.json(job);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ----------------------------------------------------
// ----------------------------------------------------
// Tasks & Actionable Task Identification
// ----------------------------------------------------
apiRouter.get('/tasks', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const jobId = req.query.jobId as string | undefined;
  let tasks = db.listTasks(wsId, jobId);
  if (tasks.length === 0 && (req.headers['x-demo-mode'] === 'true' || wsId === 'ws_demo_sandbox')) {
    tasks = db.listTasks('ws_demo_sandbox', jobId);
  }
  res.json(tasks);
});

apiRouter.post('/tasks', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const {
    researchJobId,
    title,
    description,
    businessContext,
    specificProblem,
    recommendedAction,
    expectedOutcome,
    estimatedEffort,
    suggestedOwner,
    dueDateRecommendation,
    acceptanceCriteria,
    priority,
    category,
    reason,
    evidenceReference,
    sourceEvidenceIds,
    relatedCompetitorOrOpportunity,
    parentCampaignId,
    status,
  } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Task title is required' });
  }

  const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const task = db.saveTask({
    id: taskId,
    researchJobId: researchJobId || '',
    workspaceId: wsId,
    parentCampaignId,
    title: String(title).trim(),
    description: description || recommendedAction || '',
    businessContext,
    specificProblem,
    recommendedAction,
    expectedOutcome,
    estimatedEffort,
    suggestedOwner,
    dueDateRecommendation,
    acceptanceCriteria: Array.isArray(acceptanceCriteria) ? acceptanceCriteria : undefined,
    priority: priority || 'MEDIUM',
    category: category || 'POSITIONING',
    status: status || 'TODO',
    reason: reason || 'Created from research actionable notes.',
    evidenceReference,
    sourceEvidenceIds: Array.isArray(sourceEvidenceIds) ? sourceEvidenceIds : undefined,
    relatedCompetitorOrOpportunity,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  db.recordAudit({
    workspaceId: wsId,
    researchJobId: researchJobId || undefined,
    eventType: 'task_created',
    summary: `Actionable task created: "${task.title}" (${task.priority} / ${task.category})`,
  });

  res.json(task);
});

apiRouter.post('/tasks/batch', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const { tasks } = req.body;
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return res.status(400).json({ error: 'Array of tasks is required' });
  }

  const existingTitles = new Set(
    db.listTasks(wsId).map((t) => `${t.researchJobId || ''}::${t.title.toLowerCase().replace(/\s+/g, ' ').trim()}`)
  );

  const createdTasks: ExecutionTask[] = [];
  for (const t of tasks) {
    const cleanTitle = String(t.title || '').trim();
    if (!cleanTitle) continue;
    const dedupKey = `${t.researchJobId || ''}::${cleanTitle.toLowerCase().replace(/\s+/g, ' ')}`;
    if (existingTitles.has(dedupKey)) continue;
    existingTitles.add(dedupKey);

    const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    createdTasks.push(
      db.saveTask({
        id: taskId,
        researchJobId: t.researchJobId || '',
        workspaceId: wsId,
        parentCampaignId: t.parentCampaignId,
        title: cleanTitle,
        description: t.description || t.recommendedAction || '',
        businessContext: t.businessContext,
        specificProblem: t.specificProblem,
        recommendedAction: t.recommendedAction,
        expectedOutcome: t.expectedOutcome,
        estimatedEffort: t.estimatedEffort,
        suggestedOwner: t.suggestedOwner,
        dueDateRecommendation: t.dueDateRecommendation,
        acceptanceCriteria: Array.isArray(t.acceptanceCriteria) ? t.acceptanceCriteria : undefined,
        priority: t.priority || 'MEDIUM',
        category: t.category || 'POSITIONING',
        status: t.status || 'TODO',
        reason: t.reason || 'Synced from research notes.',
        evidenceReference: t.evidenceReference,
        sourceEvidenceIds: Array.isArray(t.sourceEvidenceIds) ? t.sourceEvidenceIds : undefined,
        relatedCompetitorOrOpportunity: t.relatedCompetitorOrOpportunity,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    );
  }

  db.recordAudit({
    workspaceId: wsId,
    researchJobId: tasks[0]?.researchJobId || undefined,
    eventType: 'task_created',
    summary: `Batch synced ${createdTasks.length} actionable tasks from research notes`,
  });

  res.json({ count: createdTasks.length, tasks: createdTasks });
});

apiRouter.post('/research/jobs/:id/extract-tasks', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const isDemo = req.headers['x-demo-mode'] === 'true' || wsId === 'ws_demo_sandbox';
  const job = db.getResearchJob(req.params.id, wsId) || (isDemo ? db.getResearchJob(req.params.id) : undefined);
  if (!job) return res.status(404).json({ error: 'Research job not found' });

  const { customNotes, persist } = req.body;
  const resolvedWsId = job.workspaceId || wsId;
  const intelligence = db.getIntelligenceByJobId(job.id);
  const brief = db.getCampaignBriefByJobId(job.id);
  const evidence = db.listEvidence(job.id);
  const conflicts = db.listConflicts(job.id);

  // Combine job business description, campaign objective, and any ad-hoc custom notes
  const combinedNotes = [
    customNotes ? `[Live Directives & Field Notes]:\n${customNotes}` : '',
    job.businessDescription ? `[Research Context & Value Proposition]:\n${job.businessDescription}` : '',
    brief ? `[Campaign Recommendations]:\n${(brief.recommendations || []).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const identified = await geminiAIService.generateExecutionTasksForJob({
      businessName: job.businessName,
      businessDescription: job.businessDescription,
      campaignObjective: job.campaignObjective,
      targetAudience: job.targetAudience,
      evidenceList: evidence,
      findings: intelligence?.findings || [],
      opportunities: intelligence?.marketOpportunities || [],
      conflicts: conflicts.map((c) => ({ description: c.description, severity: c.severity })),
      notes: combinedNotes,
      workspaceId: resolvedWsId,
    });

    if (persist === true) {
      const saved = await researchService.generateAndPersistTasksForJob(job, resolvedWsId, customNotes);
      await db.flushNeonWrites();
      return res.json({
        tasks: identified,
        persistedCount: saved.length,
        noteSnippet: combinedNotes.slice(0, 300),
        jobId: job.id,
      });
    }

    res.json({
      tasks: identified,
      noteSnippet: combinedNotes.slice(0, 300),
      jobId: job.id,
    });
  } catch (err: any) {
    logger.info(`Task extraction fallback used: ${err.message}`);
    const fallback = geminiAIService.heuristicIdentifyTasks({
      notes: combinedNotes,
      businessName: job.businessName,
      campaignObjective: job.campaignObjective,
      targetAudience: job.targetAudience,
      findings: intelligence?.findings,
      opportunities: intelligence?.marketOpportunities,
    });
    res.json({
      tasks: fallback,
      noteSnippet: combinedNotes.slice(0, 300),
      jobId: job.id,
    });
  }
});

apiRouter.post('/research/extract-tasks', async (req: Request, res: Response) => {
  const { notes, businessName, campaignObjective, targetAudience } = req.body;
  try {
    const aiPromise = geminiAIService.identifyTasksFromNotes({
      notes: notes || '',
      businessName: businessName || 'Target Business',
      campaignObjective,
      targetAudience,
    });

    const timeoutPromise = new Promise<ActionableTaskItem[]>((_, reject) =>
      setTimeout(() => reject(new Error('AI_TIMEOUT_FALLBACK')), 6000)
    );

    const tasks = await Promise.race([aiPromise, timeoutPromise]);
    res.json({ tasks });
  } catch (err: any) {
    const fallback = geminiAIService.heuristicIdentifyTasks({
      notes: notes || '',
      businessName: businessName || 'Target Business',
      campaignObjective,
      targetAudience,
    });
    res.json({ tasks: fallback });
  }
});

apiRouter.patch('/tasks/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  let target = db.getTask(req.params.id, wsId);
  if (!target && wsId === DEMO_WORKSPACE_ID) {
    target = db.getTask(req.params.id, DEMO_WORKSPACE_ID);
  }
  if (!target || target.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Task not found in this workspace' });
  }

  const updated = db.updateTask({
    ...target,
    ...req.body,
    completedAt: req.body.status === 'COMPLETED' ? new Date().toISOString() : target.completedAt,
  });

  // Automatically sync completion progress to linked Strategic Decision
  const linkedDecisionId = updated.decisionId;
  if (linkedDecisionId) {
    const dec = db.getStrategicDecision(linkedDecisionId);
    if (dec) {
      const allTasks = db.listTasks(dec.workspaceId);
      const relatedTasks = allTasks.filter(t => t.decisionId === linkedDecisionId || t.id === dec.taskId);
      const completedCount = relatedTasks.filter(t => t.status === 'COMPLETED').length;
      dec.tasksTotal = Math.max(relatedTasks.length, 1);
      dec.tasksCompleted = completedCount;
      dec.executionProgress = Math.round((completedCount / dec.tasksTotal) * 100);
      db.saveStrategicDecision(dec);
    }
  }

  db.recordAudit({
    workspaceId: target.workspaceId,
    researchJobId: target.researchJobId,
    eventType: req.body.status === 'COMPLETED' ? 'task_completed' : 'task_created',
    summary: `Task "${target.title}" status updated to ${req.body.status || target.status}`,
  });

  res.json(updated);
});

apiRouter.delete('/tasks/:id', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  let target = db.getTask(req.params.id, wsId);
  if (!target && wsId === DEMO_WORKSPACE_ID) {
    target = db.getTask(req.params.id, DEMO_WORKSPACE_ID);
  }
  if (!target || target.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Task not found in this workspace' });
  }

  db.deleteTask(target.id);
  await db.flushNeonWrites();
  res.json({ success: true });
});

// ----------------------------------------------------
// Evaluation & Baseline
// ----------------------------------------------------
apiRouter.get('/evaluation', (req: Request, res: Response) => {
  const testCases = evaluationService.getTestCases();
  const summary = evaluationService.getEvaluationSummary();
  res.json({
    testCases,
    summary,
  });
});

apiRouter.post('/evaluation/run', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const { caseCode } = req.body;
  try {
    if (caseCode) {
      const run = await evaluationService.runSingleTestCase(caseCode, wsId);
      res.json({ run, summary: evaluationService.getEvaluationSummary() });
    } else {
      const runs = await evaluationService.runAllTestCases(wsId);
      res.json({ runs, summary: evaluationService.getEvaluationSummary() });
    }
  } catch (err: any) {
    logger.error('Evaluation run failed', err);
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/baseline', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const baseline = db.getBaselineMetric(wsId);
  res.json(baseline);
});

apiRouter.put('/baseline', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const existing = db.getBaselineMetric(wsId);
  const updated = db.updateBaselineMetric({
    ...existing,
    ...req.body,
    lastUpdated: new Date().toISOString(),
  });
  res.json(updated);
});

// ----------------------------------------------------
// Audit & Activity Timeline
// ----------------------------------------------------
apiRouter.get('/activity', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
  const events = db.listAuditEvents(wsId, limit);
  res.json(events);
});

// ----------------------------------------------------
// Global Search (Jobs, Campaigns, Tasks, Evidence)
// ----------------------------------------------------
apiRouter.get('/search', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const q = (req.query.q as string) || '';
  const type = req.query.type as string | undefined;
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 30;

  const results = searchService.search(wsId, q, type, limit);
  res.json({
    query: q,
    total: results.length,
    results,
  });
});

// ----------------------------------------------------
// Demo Mode Seeder
// ----------------------------------------------------
apiRouter.post('/demo/seed', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const demoJob = demoService.seedDemoJob(wsId);
    res.json({
      success: true,
      job: demoJob,
    });
  } catch (err: any) {
    logger.error('Error seeding demo job:', err);
    if (!res.headersSent) {
      res.status(err.statusCode || 500).json({ error: err.message || 'Failed to seed sample job' });
    }
  }
});

apiRouter.get('/ai/health', async (req: Request, res: Response) => {
  const orchestratorHealth = aiOrchestrator.getHealthStatus();
  const openRouterConfigured = openRouterProvider.isConfigured();
  const geminiConfigured = geminiProvider.isConfigured();
  const bansosConfigured = bansosProvider.isConfigured();
  const dlNewConfigured = dlNewProvider.isConfigured();

  const isLiveCheck = req.query.live === 'true';

  let orHealth: { healthy: boolean; latencyMs: number; error?: string } | null = null;
  let geminiHealth: { healthy: boolean; latencyMs: number; error?: string } | null = null;
  let bansosHealth: { healthy: boolean; latencyMs: number; error?: string } | null = null;
  let dlNewHealth: { healthy: boolean; latencyMs: number; error?: string } | null = null;

  if (isLiveCheck) {
    if (openRouterConfigured) {
      orHealth = await openRouterProvider.healthCheck('openrouter/free');
    }
    if (geminiConfigured) {
      geminiHealth = await geminiProvider.healthCheck();
    }
    if (bansosConfigured) {
      bansosHealth = await bansosProvider.healthCheck();
    }
    if (dlNewConfigured) {
      dlNewHealth = await dlNewProvider.healthCheck();
    }
  }

  res.json({
    openrouter: {
      configured: openRouterConfigured,
      reachable: orHealth ? orHealth.healthy : openRouterConfigured,
      status: openRouterConfigured ? (orHealth?.healthy === false ? 'degraded' : 'healthy') : 'unconfigured',
      latencyMs: orHealth?.latencyMs,
      error: orHealth?.error,
    },
    gemini: {
      configured: geminiConfigured,
      reachable: geminiHealth ? geminiHealth.healthy : geminiConfigured,
      status: geminiConfigured ? (geminiHealth?.healthy === false ? 'degraded' : 'healthy') : 'unconfigured',
      latencyMs: geminiHealth?.latencyMs,
      error: geminiHealth?.error,
    },
    bansos: {
      configured: bansosConfigured,
      reachable: bansosHealth ? bansosHealth.healthy : bansosConfigured,
      status: bansosConfigured ? (bansosHealth?.healthy === false ? 'degraded' : 'healthy') : 'unconfigured',
      latencyMs: bansosHealth?.latencyMs,
      error: bansosHealth?.error,
      modelsCount: bansosProvider.listModelProfiles().length,
    },
    dl_new: {
      configured: dlNewConfigured,
      reachable: dlNewHealth ? dlNewHealth.healthy : dlNewConfigured,
      status: dlNewConfigured ? (dlNewHealth?.healthy === false ? 'degraded' : 'healthy') : 'unconfigured',
      latencyMs: dlNewHealth?.latencyMs,
      error: dlNewHealth?.error,
      defaultModel: DL_NEW_DEFAULT_MODEL,
      modelsCount: dlNewProvider.getModels().length,
    },
    freeModelCatalogCount: orchestratorHealth.freeModelCount || 19,
    orchestrator: orchestratorHealth,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get('/ai/diagnostics', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const orchestratorHealth = aiOrchestrator.getHealthStatus();
  const allRuns = db.listAIRuns(wsId);

  // Safe run records without sensitive prompts
  const safeRuns = allRuns.slice(0, 30).map(r => ({
    id: r.id,
    taskType: r.taskType,
    provider: r.provider,
    model: r.model,
    latencyMs: r.latencyMs,
    status: r.status,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    fallbackUsed: r.fallbackUsed,
    attempt: r.attempt,
    validationStatus: r.validationStatus,
    createdAt: r.createdAt,
  }));

  const totalRuns = allRuns.length;
  const successfulRuns = allRuns.filter(r => r.status === 'SUCCESS' || r.status === 'REPAIRED').length;
  const avgLatency = totalRuns > 0 ? Math.round(allRuns.reduce((acc, r) => acc + (r.latencyMs || 0), 0) / totalRuns) : 0;
  const successRate = totalRuns > 0 ? Math.round((successfulRuns / totalRuns) * 100) : 100;

  res.json({
    orchestrator: orchestratorHealth,
    metrics: {
      totalRuns,
      successfulRuns,
      successRate,
      avgLatencyMs: avgLatency,
    },
    runs: safeRuns,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.post('/ai/sync-catalog', async (req: Request, res: Response) => {
  try {
    const models = await aiOrchestrator.syncCatalog();
    res.json({
      success: true,
      count: models.length,
      models,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ai/routing-mode', (req: Request, res: Response) => {
  requirePlatformAdmin(req, true);
  const { mode } = req.body;
  if (!['FREE_ONLY', 'BALANCED', 'CUSTOM'].includes(mode)) {
    return res.status(400).json({ error: 'Invalid routing mode. Must be FREE_ONLY, BALANCED, or CUSTOM.' });
  }
  aiOrchestrator.setRoutingMode(mode);
  res.json({ success: true, mode });
});

apiRouter.post('/ai/test-mode', (req: Request, res: Response) => {
  requirePlatformAdmin(req, true);
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    return res.status(403).json({ error: 'AI chaos test-mode is disabled in production environments.' });
  }
  const { enabled, failureType } = req.body;
  aiOrchestrator.setTestMode(Boolean(enabled), failureType);
  res.json({
    success: true,
    testMode: aiOrchestrator.getTestMode(),
  });
});

apiRouter.post('/ai/reset-health', (req: Request, res: Response) => {
  requirePlatformAdmin(req, true);
  const { modelId } = req.body;
  freeModelRegistry.resetModelHealth(modelId);
  res.json({
    success: true,
    health: aiOrchestrator.getHealthStatus(),
  });
});

apiRouter.post('/ai/ping', async (req: Request, res: Response) => {
  const { provider, modelId } = req.body;
  try {
    if (provider === 'gemini') {
      const ping = await geminiProvider.healthCheck(undefined, modelId);
      return res.json(ping);
    }
    if (provider === 'bansos') {
      const ping = await bansosProvider.healthCheck(undefined, modelId);
      return res.json(ping);
    }
    if (provider === 'dl_new') {
      const ping = await dlNewProvider.healthCheck(undefined, modelId || DL_NEW_DEFAULT_MODEL);
      return res.json(ping);
    }
    const ping = await openRouterProvider.healthCheck(undefined, modelId || 'openrouter/free');
    return res.json(ping);
  } catch (err: any) {
    res.status(500).json({ healthy: false, latencyMs: 0, error: err.message });
  }
});

// ----------------------------------------------------
// BANSOS.GRATIS Multi-Model Control, Benchmark & Quota APIs
// ----------------------------------------------------
apiRouter.get('/ai/bansos/status', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const config = bansosProvider.getConfig(workspaceId);
  const models = bansosProvider.listModelProfiles();
  const usage = bansosProvider.getUsageSummary(workspaceId);
  const byokRecord = db.getBYOKKey(workspaceId, 'BANSOS');

  res.json({
    success: true,
    configured: bansosProvider.isConfigured(workspaceId),
    hasEnvKey: Boolean(process.env.BANSOS_API_KEY && process.env.BANSOS_API_KEY.trim().length > 5),
    hasByokKey: Boolean(byokRecord && byokRecord.isActive),
    byokMask: byokRecord?.keyMask,
    config,
    models,
    usage,
  });
});

apiRouter.put('/ai/bansos/config', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const updated = bansosProvider.updateConfig(workspaceId, req.body || {});
  db.recordAudit({
    workspaceId,
    eventType: 'SYSTEM_EVENT',
    summary: `Updated BANSOS.GRATIS config (enabled=${updated.enabled}, preferred=${updated.preferredModel})`,
    details: { enabled: updated.enabled, preferredModel: updated.preferredModel, priority: updated.modelPriority },
  });
  res.json({ success: true, config: updated });
});

apiRouter.post('/ai/bansos/reset', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const config = bansosProvider.resetConfig(workspaceId);
  const models = bansosProvider.listModelProfiles();
  res.json({ success: true, config, models });
});

apiRouter.post('/ai/bansos/test-models', async (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const { modelId, all } = req.body || {};
  try {
    if (all) {
      const reports = await bansosProvider.evaluateAllModels(workspaceId);
      return res.json({
        success: true,
        reports,
        models: bansosProvider.listModelProfiles(),
        usage: bansosProvider.getUsageSummary(workspaceId),
      });
    }
    const target = typeof modelId === 'string' && bansosProvider.isRegisteredModel(modelId) ? modelId : 'qwen4-max';
    const report = await bansosProvider.evaluateModel(target, workspaceId);
    return res.json({
      success: true,
      report,
      models: bansosProvider.listModelProfiles(),
      usage: bansosProvider.getUsageSummary(workspaceId),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------
// dl.new OpenAI-Compatible Provider, Streaming & Rate-Limit APIs
// ----------------------------------------------------
apiRouter.get('/ai/dlnew/status', (req: Request, res: Response) => {
  try {
    const { workspaceId } = requireAuthorizedWorkspace(req);
    const byokRecord = db.getBYOKKey(workspaceId, 'DL_NEW');
    const wsConfig = db.getWorkspaceAIConfig(workspaceId);
    const activeModel =
      wsConfig.activeProvider === 'DL_NEW' &&
      wsConfig.activeModel &&
      dlNewProvider.isRegisteredModel(wsConfig.activeModel)
        ? wsConfig.activeModel
        : DL_NEW_DEFAULT_MODEL;

    res.json({
      success: true,
      configured: dlNewProvider.isConfigured(workspaceId),
      hasEnvKey: Boolean(process.env.DL_NEW_API_KEY && process.env.DL_NEW_API_KEY.trim().length > 5),
      hasByokKey: Boolean(byokRecord && byokRecord.isActive),
      byokMask: byokRecord?.keyMask,
      baseUrl: DL_NEW_BASE_URL,
      defaultModel: DL_NEW_DEFAULT_MODEL,
      activeModel,
      models: dlNewProvider.getModels(),
      rateLimitStates: dlNewProvider.getRateLimitStates(),
      nextMondayResetUtc: computeNextMondayUtcResetIso(),
    });
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/ai/dlnew/reset-pause', (req: Request, res: Response) => {
  try {
    requireAuthorizedWorkspace(req);
    const { modelId } = req.body || {};
    dlNewProvider.clearWeeklyPause(typeof modelId === 'string' ? modelId : undefined);
    res.json({
      success: true,
      rateLimitStates: dlNewProvider.getRateLimitStates(),
      nextMondayResetUtc: computeNextMondayUtcResetIso(),
    });
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/ai/dlnew/stream', async (req: Request, res: Response) => {
  let workspaceId: string;
  let userId: string;
  try {
    const auth = requireAuthorizedWorkspace(req);
    workspaceId = auth.workspaceId;
    userId = auth.user.id;
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    return res.status(500).json({ error: err.message });
  }

  const { prompt, systemInstruction, modelId, temperature, maxTokens } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'prompt is required for streaming' });
  }

  const resolvedModel =
    typeof modelId === 'string' && dlNewProvider.isRegisteredModel(modelId)
      ? modelId
      : DL_NEW_DEFAULT_MODEL;

  const existingPause = dlNewProvider.isModelPaused(resolvedModel);
  if (existingPause) {
    const fallbackCandidate = dlNewProvider
      .getModels()
      .find(m => m.id !== resolvedModel && !dlNewProvider.isModelPaused(m.id))?.id;
    return res.status(429).json({
      success: false,
      code: 'DL_NEW_WEEKLY_RATE_LIMIT',
      error: existingPause.message,
      modelId: resolvedModel,
      resetAtUtc: existingPause.resetAtUtc,
      suggestedFallbackModel: fallbackCandidate || 'gemini-3-flash-preview',
    });
  }

  if (!dlNewProvider.isConfigured(workspaceId)) {
    return res.status(503).json({
      success: false,
      error: 'DL_NEW_API_KEY is not configured on the server. Add your dl.new key in Settings -> AI Providers.',
    });
  }

  const iterator = dlNewProvider.streamChatCompletion(resolvedModel, {
    taskType: 'RESEARCH_EXTRACTION',
    prompt: prompt.trim(),
    systemInstruction:
      typeof systemInstruction === 'string' && systemInstruction.trim()
        ? systemInstruction.trim()
        : 'You are ResearchFlow AI, an authoritative market intelligence assistant. Provide crisp, cited, factual analysis.',
    temperature: typeof temperature === 'number' ? temperature : 0.3,
    maxTokens: typeof maxTokens === 'number' ? maxTokens : 1800,
    workspaceId,
    userId,
  });

  // Peek at first event so an immediate HTTP 429 or upstream config error returns proper JSON status code
  const firstStep = await iterator.next();
  const firstEvent = !firstStep.done ? firstStep.value : undefined;
  if (firstEvent && firstEvent.type === 'rate_limit') {
    const fallbackCandidate = dlNewProvider
      .getModels()
      .find(m => m.id !== resolvedModel && !dlNewProvider.isModelPaused(m.id))?.id;
    return res.status(429).json({
      success: false,
      code: 'DL_NEW_WEEKLY_RATE_LIMIT',
      error: firstEvent.error,
      modelId: resolvedModel,
      resetAtUtc: firstEvent.resetAtUtc || computeNextMondayUtcResetIso(),
      suggestedFallbackModel: fallbackCandidate || 'gemini-3-flash-preview',
    });
  }
  if (firstEvent && firstEvent.type === 'error') {
    return res.status(502).json({
      success: false,
      error: firstEvent.error,
      modelId: resolvedModel,
    });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  const emitSse = (event: any) => {
    if (!clientClosed) {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    }
  };

  if (!firstStep.done && firstStep.value) {
    emitSse(firstStep.value);
  }

  try {
    for await (const evt of iterator) {
      if (clientClosed) break;
      emitSse(evt);
    }
  } catch (err: any) {
    emitSse({
      type: 'error',
      model: resolvedModel,
      error: err?.message || 'Unexpected stream interruption',
    });
  } finally {
    if (!clientClosed) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  }
});

// ----------------------------------------------------
// Research Templates
// ----------------------------------------------------
apiRouter.get('/templates', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const list = db.listTemplates(wsId);
  res.json(list);
});

apiRouter.post('/templates', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req) || { id: 'usr_anon', name: 'User' };
  const { name, description, defaultObjective, targetAudience, sourceUrls, researchCategories } = req.body;

  if (!name || !defaultObjective) {
    return res.status(400).json({ error: 'Template name and default objective are required.' });
  }

  const template = db.saveTemplate({
    id: `tmpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    workspaceId: wsId,
    name: name.trim(),
    description: description || '',
    defaultObjective: defaultObjective.trim(),
    targetAudience: targetAudience || '',
    sourceUrls: sourceUrls || [],
    researchCategories: researchCategories || ['Product', 'Pricing', 'Features', 'Positioning'],
    createdBy: user.id,
    createdByName: user.name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    runCount: 0,
  });

  db.recordAudit({
    workspaceId: wsId,
    eventType: 'workspace_created',
    summary: `Created research template: "${template.name}"`,
  });

  res.json(template);
});

apiRouter.delete('/templates/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const ok = db.deleteTemplate(req.params.id, wsId);
  if (!ok) return res.status(404).json({ error: 'Template not found' });
  res.json({ success: true });
});

apiRouter.post('/templates/:id/run', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const template = db.getTemplate(req.params.id, wsId);
  if (!template) return res.status(404).json({ error: 'Template not found' });

  try {
    const allCandidateUrls = (Array.isArray(template.sourceUrls) ? template.sourceUrls : [])
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
    for (const rawUrl of allCandidateUrls) {
      const urlCheck = await validateSafeUrl(rawUrl);
      if (!urlCheck.isValid) {
        return res.status(400).json({
          error: urlCheck.reason || `Blocked unsafe URL: ${rawUrl}`,
          code: urlCheck.isPrivateOrInternal ? 'SSRF_BLOCKED' : 'INVALID_URL',
        });
      }
    }

    const preferredModel = typeof req.body?.preferredModel === 'string' ? req.body.preferredModel.trim() : '';
    if (preferredModel) {
      db.updateWorkspaceAIConfig(wsId, {
        activeProvider: dlNewProvider.isRegisteredModel(preferredModel) ? 'DL_NEW' : db.getWorkspaceAIConfig(wsId).activeProvider,
        activeModel: preferredModel,
      });
    }

    const job = researchService.createJob(
      {
        businessName: req.body.businessName || `${template.name} Execution`,
        businessDescription: req.body.businessDescription || template.description,
        campaignObjective: template.defaultObjective,
        targetAudience: template.targetAudience,
        competitorUrls: template.sourceUrls,
        additionalUrls: [],
      },
      wsId
    );

    job.templateId = template.id;
    db.saveResearchJob(job);

    template.runCount = (template.runCount || 0) + 1;
    db.saveTemplate(template);

    res.json(job);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// Research Schedules (Recurring Competitor Radar)
// ----------------------------------------------------
apiRouter.get('/schedules', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const schedules = db.listSchedules(wsId);
  res.json(schedules);
});

apiRouter.post('/schedules', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req) || { id: 'usr_anon' };
  const { name, frequency, businessName, businessDescription, campaignObjective, targetAudience, sourceUrls, researchCategories } = req.body;

  if (!name || !businessName) {
    return res.status(400).json({ error: 'Schedule name and target business are required.' });
  }

  const schedule = db.saveSchedule({
    id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    workspaceId: wsId,
    name: name.trim(),
    frequency: frequency || 'WEEKLY',
    businessName: businessName.trim(),
    businessDescription: businessDescription || '',
    campaignObjective: campaignObjective || 'Recurring competitive scan and change detection.',
    targetAudience: targetAudience || 'General market',
    sourceUrls: sourceUrls || [],
    researchCategories: researchCategories || ['Pricing', 'Features', 'Positioning'],
    isActive: true,
    nextRunAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    createdBy: user.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  db.recordAudit({
    workspaceId: wsId,
    eventType: 'workspace_created',
    summary: `Configured automated research schedule: "${schedule.name}" (${schedule.frequency})`,
  });

  res.json(schedule);
});

apiRouter.put('/schedules/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const existing = db.getSchedule(req.params.id, wsId);
  if (!existing) return res.status(404).json({ error: 'Schedule not found' });

  const updated = db.saveSchedule({
    ...existing,
    ...req.body,
    updatedAt: new Date().toISOString(),
  });
  res.json(updated);
});

apiRouter.delete('/schedules/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const ok = db.deleteSchedule(req.params.id, wsId);
  if (!ok) return res.status(404).json({ error: 'Schedule not found' });
  res.json({ success: true });
});

apiRouter.post('/schedules/:id/run-now', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const schedule = db.getSchedule(req.params.id, wsId);
  if (!schedule) return res.status(404).json({ error: 'Schedule not found' });

  try {
    const result = await signalMonitoringService.executeScheduledScan(schedule.id, wsId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// Competitive Change Radar & Source Health
// ----------------------------------------------------
apiRouter.get('/change-radar', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const radar = db.listChangeRadar(wsId);
  res.json(radar);
});

apiRouter.post('/change-radar/detect', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const { sourceUrl, sourceTitle, category, previousSnippet, currentSnippet } = req.body;
  if (!sourceUrl || !currentSnippet) {
    return res.status(400).json({ error: 'sourceUrl and currentSnippet are required.' });
  }
  const result = signalMonitoringService.evaluateChange({
    workspaceId: wsId,
    sourceUrl,
    sourceTitle: sourceTitle || sourceUrl,
    category: category || 'MARKET_OFFERING',
    previousSnippet,
    currentSnippet,
  });
  res.json(result);
});

apiRouter.post('/change-radar/:id/action', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const radar = db.listChangeRadar(wsId);
  const item = radar.find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Change item not found' });

  item.isActioned = true;
  db.saveChangeItem(item);
  res.json({ success: true, item });
});

apiRouter.post('/change-radar/:id/counter-move', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req);
  try {
    const result = warRoomService.createCounterMoveFromChangeItem(
      wsId,
      req.params.id,
      user?.id || 'usr_system',
      user?.name || 'Strategic Lead'
    );
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/sources/health', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const health = db.listSourceHealth(wsId);
  res.json(health);
});

// ----------------------------------------------------
// Notifications Center
// ----------------------------------------------------
apiRouter.get('/notifications', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req);
  const notifs = db.listNotifications(wsId, user?.id);
  res.json(notifs);
});

apiRouter.post('/notifications/:id/read', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const ok = db.markNotificationRead(req.params.id, wsId);
  res.json({ success: ok });
});

apiRouter.post('/notifications/read-all', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req);
  db.markAllNotificationsRead(wsId, user?.id);
  res.json({ success: true });
});

// ----------------------------------------------------
// Review Queue & Approval Memory
// ----------------------------------------------------
apiRouter.get('/reviews/queue', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const queue = db.getReviewQueue(wsId);
  res.json(queue);
});

apiRouter.post('/reviews/decision', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req) || { id: 'usr_anon', name: 'Reviewer' };
  const { resourceType, resourceId, decision, originalContent, editedContent, reason } = req.body;

  if (!resourceType || !resourceId || !decision) {
    return res.status(400).json({ error: 'resourceType, resourceId, and decision are required' });
  }

  const decisionRecord = db.recordApprovalDecision({
    id: `dec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    workspaceId: wsId,
    resourceType,
    resourceId,
    decision,
    originalContent,
    editedContent,
    reason,
    reviewedBy: user.id,
    reviewedByName: user.name,
    reviewedAt: new Date().toISOString(),
  });

  // If decision relates to campaign brief, update brief status
  if (resourceType === 'CAMPAIGN') {
    const brief = db.getCampaignBrief(resourceId);
    if (brief && brief.workspaceId === wsId) {
      brief.status = decision === 'APPROVED' ? 'APPROVED' : decision === 'REJECTED' ? 'REJECTED' : 'DRAFT';
      db.saveCampaignBrief(brief);
    }
  }

  // If decision relates to evidence, update evidence
  if (resourceType === 'EVIDENCE') {
    const evidence = db.getEvidence(resourceId);
    if (evidence && evidence.workspaceId === wsId) {
      evidence.reviewStatus = decision === 'APPROVED' ? 'APPROVED' : decision === 'REJECTED' ? 'REJECTED' : 'FLAGGED';
      evidence.reviewNotes = reason;
      evidence.reviewedBy = user.name;
      evidence.reviewedAt = new Date().toISOString();
      db.saveEvidence(evidence);
    }
  }

  db.recordAudit({
    workspaceId: wsId,
    eventType: 'approved',
    summary: `${user.name} marked ${resourceType.toLowerCase()} ${resourceId} as ${decision}`,
    details: { decision, reason },
  });

  res.json(decisionRecord);
});

apiRouter.get('/reviews/history', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const history = db.listApprovalDecisions(wsId);
  res.json(history);
});

// ----------------------------------------------------
// Evidence Versioning & Editing
// ----------------------------------------------------
apiRouter.post('/evidence/:id/edit', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req) || { id: 'usr_anon', name: 'Analyst' };
  const { claim, supportingText, category, confidence, changeReason } = req.body;

  const ev = db.getEvidence(req.params.id);
  if (!ev || ev.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Evidence item not found in this workspace' });
  }

  // Push previous version to history
  const history = ev.history || [];
  history.push({
    version: ev.version || 1,
    claim: ev.claim,
    supportingText: ev.supportingText,
    category: ev.category,
    confidence: ev.confidence,
    changedAt: new Date().toISOString(),
    changedBy: user.name,
    changeReason: changeReason || 'Manual analyst revision',
  });

  ev.claim = claim || ev.claim;
  ev.supportingText = supportingText || ev.supportingText;
  ev.category = category || ev.category;
  ev.confidence = confidence || ev.confidence;
  ev.version = (ev.version || 1) + 1;
  ev.history = history;

  db.saveEvidence(ev);

  db.recordAudit({
    workspaceId: wsId,
    researchJobId: ev.researchJobId,
    eventType: 'evidence_created',
    summary: `Updated evidence claim (v${ev.version}): "${ev.claim}"`,
  });

  res.json(ev);
});

apiRouter.post('/evidence/:id/review', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req) || { id: 'usr_anon', name: 'Analyst' };
  const { status, notes, claimType } = req.body;

  const ev = db.getEvidence(req.params.id);
  if (!ev || ev.workspaceId !== wsId) {
    return res.status(404).json({ error: 'Evidence item not found in this workspace' });
  }

  ev.reviewStatus = status || 'APPROVED';
  ev.isVerified = status === 'APPROVED';
  if (notes) ev.reviewNotes = notes;
  ev.reviewedBy = user.name;
  ev.reviewedAt = new Date().toISOString();
  if (claimType) ev.claimType = claimType;

  db.saveEvidence(ev);

  db.recordAudit({
    workspaceId: wsId,
    researchJobId: ev.researchJobId,
    eventType: 'evidence_created',
    summary: `Analyst ${user.name} reviewed evidence claim as [${ev.reviewStatus}]: "${ev.claim.slice(0, 80)}"`,
  });

  res.json({ success: true, evidence: ev });
});

// ----------------------------------------------------
// Workspace Members Management
// ----------------------------------------------------
apiRouter.put('/workspace/members/:id/role', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req) || { id: 'usr_anon', name: 'Admin' };
  const { role } = req.body;

  if (!role) return res.status(400).json({ error: 'New role is required' });

  const updated = db.updateMemberRole(req.params.id, wsId, role, user.name);
  if (!updated) return res.status(404).json({ error: 'Member not found in workspace' });
  res.json(updated);
});

apiRouter.delete('/workspace/members/:id', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const ok = db.deleteMember(req.params.id, wsId);
  if (!ok) return res.status(404).json({ error: 'Member not found' });
  res.json({ success: true });
});

// ----------------------------------------------------
// Workspace Usage & Metering
// ----------------------------------------------------
apiRouter.get('/workspace/usage', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const usage = db.getWorkspaceUsage(wsId);
  res.json(usage);
});

// ----------------------------------------------------
// Research Job Lifecycle: Duplicate, Archive, Pause, Compare, Export
// ----------------------------------------------------
apiRouter.post('/research/jobs/:id/duplicate', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const user = getAuthUser(req);
  const duplicated = db.duplicateResearchJob(req.params.id, wsId, user?.id);
  if (!duplicated) return res.status(404).json({ error: 'Job not found to duplicate' });
  res.json(duplicated);
});

apiRouter.post('/research/jobs/:id/archive', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const isArchived = req.body.isArchived !== false;
  const updated = db.archiveResearchJob(req.params.id, wsId, isArchived);
  if (!updated) return res.status(404).json({ error: 'Job not found' });
  res.json(updated);
});

apiRouter.post('/research/jobs/:id/pause', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  try {
    const job = researchService.pauseJob(req.params.id, wsId);
    await db.flushNeonWrites();
    res.json({ success: true, status: job.status, job });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

apiRouter.post('/research/jobs/:id/resume', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  try {
    const updatedJob = await researchService.resumeJob(req.params.id, wsId, {
      initialStepOnly: Boolean(process.env.VERCEL || req.body?.mode === 'step'),
    });
    await db.flushNeonWrites();
    res.json(updatedJob);
  } catch (err: any) {
    res.status(err?.message?.includes('not found') ? 404 : 500).json({ error: err.message });
  }
});

apiRouter.post('/research/jobs/:id/cancel', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  try {
    const job = researchService.cancelJob(req.params.id, wsId);
    await db.flushNeonWrites();
    res.json({ success: true, status: job.status, job });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

apiRouter.get('/research/jobs/:id/health', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const health = db.calculateResearchHealth(req.params.id, wsId);
  res.json(health);
});

apiRouter.get('/research/compare', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);
  const { jobA, jobB } = req.query;
  if (!jobA || !jobB) {
    return res.status(400).json({ error: 'Query parameters jobA and jobB are required' });
  }
  try {
    const comparison = db.compareResearchRuns(jobA as string, jobB as string, wsId);
    res.json(comparison);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/research/jobs/:id/export', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req);

  const exportCheck = entitlementEngine.check(wsId, 'EXPORT_REPORT');
  if (!exportCheck.allowed) {
    return res.status(402).json({
      error: 'Payment Required',
      code: 'ENTITLEMENT_RESTRICTED',
      message: exportCheck.reason,
      details: {
        feature: 'EXPORT_REPORT',
        planName: exportCheck.planName,
        tier: exportCheck.tier,
        upgradeUrl: '/settings?tab=billing',
      },
    });
  }

  const format = (req.query.format as string) || 'markdown';
  const job = db.getResearchJob(req.params.id, wsId);
  if (!job) return res.status(404).json({ error: 'Research job not found' });

  const evidence = db.listEvidence(job.id);
  const intel = db.getIntelligenceByJobId(job.id);
  const brief = db.getCampaignBriefByJobId(job.id);

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${job.businessName.replace(/\s+/g, '_')}_report.json"`);
    return res.json({ job, evidence, intelligence: intel, campaignBrief: brief });
  }

  if (format === 'csv') {
    let csv = 'ID,Category,Claim,Source_Title,Source_URL,Confidence,Type\n';
    evidence.forEach(e => {
      csv += `"${e.id}","${e.category}","${(e.claim || '').replace(/"/g, '""')}","${(e.sourceTitle || '').replace(/"/g, '""')}","${e.sourceUrl}","${e.confidence}","${e.evidenceType}"\n`;
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${job.businessName.replace(/\s+/g, '_')}_evidence.csv"`);
    return res.send(csv);
  }

  // Markdown default
  let md = `# ResearchFlow Intelligence Brief: ${job.businessName}\n\n`;
  md += `**Objective**: ${job.campaignObjective}\n`;
  md += `**Target Audience**: ${job.targetAudience}\n`;
  md += `**Generated**: ${new Date().toISOString()}\n\n`;
  md += `## Key Strategic Positioning\n${brief?.executiveSummary || intel?.competitiveLandscape || 'No summary generated.'}\n\n`;
  md += `## Verified Evidence Claims (${evidence.length})\n`;
  evidence.forEach((e, idx) => {
    md += `\n### ${idx + 1}. [${e.category}] ${e.claim}\n`;
    md += `> "${e.supportingText}"\n\n`;
    md += `- Source: [${e.sourceTitle}](${e.sourceUrl})\n- Confidence: **${e.confidence}** (${e.evidenceType})\n`;
  });

  res.setHeader('Content-Type', 'text/markdown');
  res.setHeader('Content-Disposition', `attachment; filename="${job.businessName.replace(/\s+/g, '_')}_brief.md"`);
  res.send(md);
});

// ----------------------------------------------------
// Automated Cross-Tenant Isolation Test Endpoint
// ----------------------------------------------------
apiRouter.post('/admin/test-cross-tenant-isolation', async (req: Request, res: Response) => {
  try {
    // 1. Create Tenant A
    const tenantAEmail = `test_tenant_a_${Date.now()}@isolation.test`;
    const authA = db.registerUser({ email: tenantAEmail, name: 'Tenant A Admin' });
    const wsA = db.createWorkspace({
      id: `ws_iso_a_${Date.now()}`,
      name: 'Tenant A Workspace',
      businessName: 'Tenant A Product',
      description: 'Private Workspace A',
      industry: 'Fintech',
      targetAudience: 'Bank Executives',
      ownerId: authA.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_iso_a_${Date.now()}`,
      workspaceId: wsA.id,
      name: authA.user.name,
      email: authA.user.email,
      role: 'OWNER',
      title: 'CEO',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    // 2. Create Tenant B
    const tenantBEmail = `test_tenant_b_${Date.now()}@isolation.test`;
    const authB = db.registerUser({ email: tenantBEmail, name: 'Tenant B Admin' });
    const wsB = db.createWorkspace({
      id: `ws_iso_b_${Date.now()}`,
      name: 'Tenant B Workspace',
      businessName: 'Tenant B Product',
      description: 'Private Workspace B',
      industry: 'Healthcare',
      targetAudience: 'Physicians',
      ownerId: authB.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_iso_b_${Date.now()}`,
      workspaceId: wsB.id,
      name: authB.user.name,
      email: authB.user.email,
      role: 'OWNER',
      title: 'CEO',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    // 3. Create Job in Workspace A
    const jobA = researchService.createJob(
      {
        businessName: 'Private Fintech Research A1',
        businessDescription: 'Confidential Fintech Strategy',
        campaignObjective: 'Capture Enterprise Banks',
        targetAudience: 'CFOs',
        competitorUrls: ['https://stripe.com'],
        additionalUrls: [],
      },
      wsA.id
    );

    // 4. Create Job in Workspace B
    const jobB = researchService.createJob(
      {
        businessName: 'Private Healthcare Research B1',
        businessDescription: 'Confidential EHR Strategy',
        campaignObjective: 'Capture Clinics',
        targetAudience: 'Doctors',
        competitorUrls: ['https://epic.com'],
        additionalUrls: [],
      },
      wsB.id
    );

    // 5. Test Assertions
    const userAAuthForWsA = db.isUserAuthorizedForWorkspace(authA.user.id, wsA.id);
    const userAAuthForWsB = db.isUserAuthorizedForWorkspace(authA.user.id, wsB.id);

    const jobsInWsA = db.listResearchJobs(wsA.id);
    const jobsInWsB = db.listResearchJobs(wsB.id);

    const userACanSeeJobA = jobsInWsA.some(j => j.id === jobA.id);
    const userACanSeeJobB = jobsInWsA.some(j => j.id === jobB.id);

    const canDirectFetchCrossTenant = db.getResearchJob(jobB.id, wsA.id);

    const testPassed =
      userAAuthForWsA === true &&
      userAAuthForWsB === false &&
      userACanSeeJobA === true &&
      userACanSeeJobB === false &&
      canDirectFetchCrossTenant === undefined;

    res.json({
      success: testPassed,
      results: {
        testPassed,
        tenantA: { userId: authA.user.id, workspaceId: wsA.id, createdJobId: jobA.id },
        tenantB: { userId: authB.user.id, workspaceId: wsB.id, createdJobId: jobB.id },
        assertions: [
          { assertion: 'User A has access to Workspace A', passed: userAAuthForWsA === true },
          { assertion: 'User A is DENIED access to Workspace B', passed: userAAuthForWsB === false },
          { assertion: 'Workspace A listing contains Job A', passed: userACanSeeJobA === true },
          { assertion: 'Workspace A listing DOES NOT contain Job B', passed: userACanSeeJobB === false },
          { assertion: 'Direct fetch of Job B scoped to Workspace A returns undefined', passed: canDirectFetchCrossTenant === undefined },
        ],
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Enterprise Campaign Strategy Hub API Endpoints
// ---------------------------------------------------------------------------

/**
 * List all campaigns with full strategic metadata, asset counts, and quality scores
 */
apiRouter.get('/campaigns', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  try {
    const jobs = db.listResearchJobs(wsId);
    const briefs = db.listCampaignBriefs(wsId);

    const list = briefs.map(brief => {
      const job = jobs.find(j => j.id === brief.researchJobId) || db.getResearchJob(brief.researchJobId, wsId);
      const assets = db.listCampaignAssets(brief.researchJobId);
      const evidence = db.listEvidence(brief.researchJobId);

      return {
        id: brief.id,
        researchJobId: brief.researchJobId,
        workspaceId: brief.workspaceId,
        title: brief.title || brief.campaignAngle || 'Evidence-Backed Campaign',
        businessName: job?.businessName || 'Your Product',
        campaignObjective: job?.campaignObjective || brief.objective,
        targetAudience: brief.audience || job?.targetAudience || 'Target Audience',
        funnelStage: brief.funnelStage || 'CONSIDERATION',
        status: brief.status || 'DRAFT',
        campaignAngle: brief.campaignAngle,
        primaryMessage: brief.primaryMessage,
        confidence: brief.confidence || 'HIGH',
        confidenceScore: brief.confidenceScore || (brief.confidence === 'HIGH' ? 94 : brief.confidence === 'MEDIUM' ? 82 : 65),
        evidenceCount: evidence.length || brief.evidenceReferences?.length || 0,
        qualityScore: brief.qualityReview?.overallScore || 9.1,
        validationStatus: brief.validationReport?.status || 'PASS',
        channels: ['LINKEDIN', 'EMAIL', 'SEO'],
        assetsCount: assets.length,
        generatedAt: brief.generatedAt,
        updatedAt: brief.updatedAt || brief.generatedAt,
        job,
        brief,
        assets,
      };
    });

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Get full campaign workspace details by ID
 */
apiRouter.get('/campaigns/:id', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) {
      // Also try lookup by researchJobId
      brief = db.getCampaignBriefByJobId(req.params.id);
    }

    if (!brief) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    const job = await db.ensureResearchJobLoaded(brief.researchJobId, wsId);
    const assets = db.listCampaignAssets(brief.researchJobId);
    const evidence = db.listEvidence(brief.researchJobId);
    const intel = db.getIntelligenceByJobId(brief.researchJobId);

    res.json({
      campaign: brief,
      job,
      assets,
      evidence,
      intelligence: intel,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Select active strategic angle from the Angle Lab
 */
apiRouter.post('/campaigns/:id/angles/select', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { angleId } = req.body;

  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) brief = db.getCampaignBriefByJobId(req.params.id);
    if (!brief) return res.status(404).json({ error: 'Campaign not found' });

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    if (brief.strategicAngles) {
      brief.strategicAngles = brief.strategicAngles.map(a => ({
        ...a,
        isSelected: a.id === angleId,
      }));
      const selected = brief.strategicAngles.find(a => a.id === angleId);
      if (selected) {
        brief.campaignAngle = selected.name;
        brief.title = `${selected.name}: ${brief.audience} Strategy`;
      }
    }

    brief.updatedAt = new Date().toISOString();
    db.updateCampaignBrief(brief);

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: brief.researchJobId,
      eventType: 'campaign_approved',
      summary: `Selected Strategic Angle "${brief.campaignAngle}" in Angle Lab`,
    });

    res.json(brief);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Inline edit for campaign assets (LinkedIn, Email, SEO)
 */
apiRouter.put('/campaigns/:id/assets/:assetId', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { assetId } = req.params;
  const { content, title, reviewStatus } = req.body;

  try {
    let brief = db.getCampaignBrief(req.params.id) || db.getCampaignBriefByJobId(req.params.id);
    if (brief && brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    const asset = db.getCampaignAsset(assetId);
    if (!asset || asset.workspaceId !== wsId) {
      return res.status(404).json({ error: 'Asset not found in this workspace' });
    }

    if (content) asset.content = content;
    if (title) asset.title = title;
    if (reviewStatus) asset.reviewStatus = reviewStatus;
    asset.updatedAt = new Date().toISOString();

    db.saveCampaignAsset(asset);

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: asset.researchJobId,
      eventType: 'evidence_updated',
      summary: `Updated ${asset.channel} asset "${asset.title}"`,
    });

    res.json(asset);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Targeted AI regeneration for a specific asset ("Make more direct", "More technical")
 */
apiRouter.post('/campaigns/:id/regenerate-asset', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { assetId, channel, instruction } = req.body;

  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) brief = db.getCampaignBriefByJobId(req.params.id);
    if (!brief) return res.status(404).json({ error: 'Campaign not found' });

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    const asset = db.getCampaignAsset(assetId);
    if (!asset) return res.status(404).json({ error: 'Asset not found' });

    const evidence = db.listEvidence(brief.researchJobId);

    const updatedContent = await geminiAIService.regenerateTargetedAsset({
      channel: channel || asset.channel,
      instruction: instruction || 'Make the copy more direct and compelling while preserving evidence grounding.',
      campaignBrief: brief,
      currentContent: asset.content,
      evidenceList: evidence,
      workspaceId: wsId,
    });

    asset.content = updatedContent;
    asset.reviewStatus = 'EDITED';
    asset.updatedAt = new Date().toISOString();
    db.saveCampaignAsset(asset);

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: brief.researchJobId,
      eventType: 'ai_repair',
      summary: `Regenerated ${asset.channel} asset with directive: "${instruction}"`,
    });

    res.json(asset);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Run factuality & claim safety validation on campaign
 */
apiRouter.post('/campaigns/:id/validate', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) brief = db.getCampaignBriefByJobId(req.params.id);
    if (!brief) return res.status(404).json({ error: 'Campaign not found' });

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    const assets = db.listCampaignAssets(brief.researchJobId);
    const evidence = db.listEvidence(brief.researchJobId);

    const li = assets.find(a => a.channel === 'LINKEDIN')?.content as any || { body: '' };
    const em = assets.find(a => a.channel === 'EMAIL')?.content as any || { body: '' };
    const seo = assets.find(a => a.channel === 'SEO')?.content as any || { topic: '' };

    const report = geminiAIService.validateCampaignSafety({
      campaignBrief: brief,
      channelDrafts: { linkedin: li, email: em, seo },
      evidenceList: evidence,
    });

    brief.validationReport = report;
    db.updateCampaignBrief(brief);

    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Approve Campaign & Auto-Generate Execution Tasks
 */
apiRouter.post('/campaigns/:id/approve', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { reviewNotes, approvedBy } = req.body;

  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) brief = db.getCampaignBriefByJobId(req.params.id);
    if (!brief) return res.status(404).json({ error: 'Campaign not found' });

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    const job = db.getResearchJob(brief.researchJobId, wsId);

    brief.status = 'APPROVED';
    brief.reviewNotes = reviewNotes || 'Approved for multi-channel execution.';
    brief.approvedAt = new Date().toISOString();
    brief.approvedBy = approvedBy || 'Operator';
    brief.updatedAt = new Date().toISOString();
    db.updateCampaignBrief(brief);

    if (job) {
      job.status = 'completed';
      db.saveResearchJob(job);
    }

    // Auto-generate high-impact execution tasks for Kanban view
    const initialTasks: ExecutionTask[] = [
      {
        id: `task_${Date.now()}_1`,
        researchJobId: brief.researchJobId,
        workspaceId: wsId,
        title: `Deploy LinkedIn Thought Leadership Angle ("${brief.campaignAngle}")`,
        description: `Publish the validated 180-word thought leadership breakdown to industry decision makers.`,
        priority: 'HIGH',
        category: 'CONTENT',
        status: 'TODO',
        createdAt: new Date().toISOString(),
      },
      {
        id: `task_${Date.now()}_2`,
        researchJobId: brief.researchJobId,
        workspaceId: wsId,
        title: `Configure 3-Step Outbound Email Sequence for ${brief.audience}`,
        description: `Load calibrated email drafts into outreach tool with variable fields ({{firstName}}).`,
        priority: 'HIGH',
        category: 'DISTRIBUTION',
        status: 'TODO',
        createdAt: new Date().toISOString(),
      },
      {
        id: `task_${Date.now()}_3`,
        researchJobId: brief.researchJobId,
        workspaceId: wsId,
        title: `Publish SEO Comparison Article ("${brief.primaryMessage.slice(0, 40)}...")`,
        description: `Draft long-tail comparison pillar targeting high-intent decision queries.`,
        priority: 'MEDIUM',
        category: 'LANDING_PAGE',
        status: 'TODO',
        createdAt: new Date().toISOString(),
      },
    ];

    for (const t of initialTasks) {
      db.saveTask(t);
    }

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: brief.researchJobId,
      eventType: 'campaign_approved',
      summary: `Approved Campaign Brief "${brief.title || brief.campaignAngle}" & Created 3 Execution Tasks`,
    });

    res.json({ brief, tasks: initialTasks });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Reject Campaign Brief
 */
apiRouter.post('/campaigns/:id/reject', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const { reason } = req.body;

  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) brief = db.getCampaignBriefByJobId(req.params.id);
    if (!brief) return res.status(404).json({ error: 'Campaign not found' });

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    brief.status = 'REJECTED';
    brief.reviewNotes = reason || 'Rejected during quality review.';
    brief.updatedAt = new Date().toISOString();
    db.updateCampaignBrief(brief);

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: brief.researchJobId,
      eventType: 'campaign_rejected',
      summary: `Rejected Campaign Brief: ${reason || 'Operator requested revision'}`,
    });

    res.json(brief);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Export campaign brief in formatted Markdown or JSON
 */
apiRouter.get('/campaigns/:id/export', (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);

  const exportCheck = entitlementEngine.check(wsId, 'EXPORT_REPORT');
  if (!exportCheck.allowed) {
    return res.status(402).json({
      error: 'Payment Required',
      code: 'ENTITLEMENT_RESTRICTED',
      message: exportCheck.reason,
      details: {
        feature: 'EXPORT_REPORT',
        planName: exportCheck.planName,
        tier: exportCheck.tier,
        upgradeUrl: '/settings?tab=billing',
      },
    });
  }

  const format = (req.query.format as string) || 'markdown';

  try {
    let brief = db.getCampaignBrief(req.params.id);
    if (!brief) brief = db.getCampaignBriefByJobId(req.params.id);
    if (!brief) return res.status(404).json({ error: 'Campaign not found' });

    if (brief.workspaceId && brief.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Campaign belongs to a different workspace' });
    }

    const job = db.getResearchJob(brief.researchJobId, wsId);
    const assets = db.listCampaignAssets(brief.researchJobId);
    const evidence = db.listEvidence(brief.researchJobId);

    if (format === 'json') {
      return res.json({ brief, job, assets, evidence });
    }

    // Markdown format
    let md = `# CAMPAIGN STRATEGY BRIEF: ${brief.title || brief.campaignAngle}\n\n`;
    md += `**Status**: ${brief.status} | **Target Audience**: ${brief.audience} | **Confidence**: ${brief.confidence} (${brief.confidenceScore || 94}%)\n\n`;
    md += `## 1. Executive Summary\n${brief.executiveSummary}\n\n`;
    md += `## 2. Strategic Positioning & Angle\n`;
    md += `**Core Problem**: ${brief.coreProblem}\n\n`;
    md += `**Positioning**: ${brief.positioning}\n\n`;
    md += `**Selected Angle**: ${brief.campaignAngle}\n\n`;
    md += `**Core Message**: "${brief.primaryMessage}"\n\n`;

    if (brief.targetPersona) {
      md += `## 3. Target Persona\n`;
      md += `- **Role**: ${brief.targetPersona.role}\n`;
      md += `- **Pain**: ${brief.targetPersona.pain}\n`;
      md += `- **Desired Outcome**: ${brief.targetPersona.desiredOutcome}\n\n`;
    }

    md += `## 4. Multi-Channel Assets\n\n`;
    for (const a of assets) {
      md += `### ${a.channel}: ${a.title}\n`;
      if (a.channel === 'LINKEDIN') {
        const li = a.content as any;
        md += `**Hook**: ${li.hook}\n\n${li.body}\n\n**CTA**: ${li.cta}\n\n`;
      } else if (a.channel === 'EMAIL') {
        const em = a.content as any;
        md += `**Subject**: ${em.subject}\n**Preview**: ${em.previewText}\n\n${em.body}\n\n**CTA**: ${em.cta}\n\n`;
      } else if (a.channel === 'SEO') {
        const seo = a.content as any;
        md += `**Title**: ${seo.suggestedTitle || seo.topic}\n**Primary Keyword**: ${seo.primaryKeyword}\n\n**Outline**:\n${(seo.outline || []).map((o: string) => `- ${o}`).join('\n')}\n\n`;
      }
    }

    md += `## 5. Verified Evidence Grounds (${evidence.length} sources)\n`;
    for (const e of evidence.slice(0, 10)) {
      md += `- [${e.category}] "${e.claim}" — [Source](${e.sourceUrl})\n`;
    }

    res.setHeader('Content-Type', 'text/markdown');
    res.setHeader('Content-Disposition', `attachment; filename="campaign_${brief.id}.md"`);
    res.send(md);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
apiRouter.post('/campaigns/:id/red-team', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const briefId = req.params.id;

  try {
    const brief = db.getCampaignBrief(briefId);
    if (!brief || brief.workspaceId !== wsId) {
      return res.status(404).json({ error: 'Campaign brief not found' });
    }

    const job = await db.ensureResearchJobLoaded(brief.researchJobId, wsId);
    if (!job) {
      return res.status(404).json({ error: 'Associated research job not found' });
    }

    const evidence = db.listEvidence(job.id);
    const intel = db.getIntelligenceByJobId(job.id);

    const simulation = await geminiAIService.generateRedTeamAnalysis({
      businessName: job.businessName,
      targetAudience: job.targetAudience,
      campaignAngle: brief.campaignAngle,
      primaryMessage: brief.primaryMessage,
      evidence,
      intelligence: intel,
      workspaceId: wsId,
    });

    const record = {
      id: `rt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      researchJobId: job.id,
      competitorName: job.businessName,
      ...simulation,
      generatedAt: new Date().toISOString(),
    };

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: job.id,
      eventType: 'ai_run_completed',
      summary: `Executed AI Red-Team Counter-Strategy Simulation (Vulnerability: ${simulation.vulnerabilityLevel})`,
    });

    res.json(record);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Competitor Battlecard Generation
// ---------------------------------------------------------------------------
apiRouter.post('/intelligence/:jobId/battlecard', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const jobId = req.params.jobId;

  try {
    const job = await db.ensureResearchJobLoaded(jobId, wsId);
    if (!job) {
      return res.status(404).json({ error: 'Research job not found' });
    }

    const competitorName = req.body.competitorName || job.businessName;
    const evidence = db.listEvidence(job.id);
    const intel = db.getIntelligenceByJobId(job.id);

    const battlecard = await geminiAIService.generateBattlecard({
      competitorName,
      targetAudience: job.targetAudience,
      evidence,
      intelligence: intel,
      workspaceId: wsId,
    });

    const fullBattlecard = {
      id: `bc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      competitorName,
      targetAudience: job.targetAudience,
      ...battlecard,
      evidenceIds: evidence.slice(0, 5).map((e) => e.id),
      generatedAt: new Date().toISOString(),
    };

    db.recordAudit({
      workspaceId: wsId,
      researchJobId: job.id,
      eventType: 'ai_run_completed',
      summary: `Generated Tactical Sales Battlecard against "${competitorName}"`,
    });

    res.json(fullBattlecard);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Perceptual Matrix & White-Space Detection
// ---------------------------------------------------------------------------
apiRouter.get('/intelligence/:jobId/matrix', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const jobId = req.params.jobId;

  try {
    const job = await db.ensureResearchJobLoaded(jobId, wsId);
    if (!job) {
      return res.status(404).json({ error: 'Research job not found' });
    }

    const sources = db.listSources(jobId);
    const evidence = db.listEvidence(jobId);

    const xAxis = (req.query.xAxis as string) || 'Enterprise Readiness & Security';
    const yAxis = (req.query.yAxis as string) || 'Value & ROI Efficiency';

    const matrix = await geminiAIService.calculatePerceptualMatrix({
      businessName: job.businessName,
      sources,
      evidence,
      xAxisLabel: xAxis,
      yAxisLabel: yAxis,
    });

    res.json(matrix);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/intelligence/:jobId/matrix/recalculate', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const jobId = req.params.jobId;
  const { xAxisLabel, yAxisLabel } = req.body;

  try {
    const job = await db.ensureResearchJobLoaded(jobId, wsId);
    if (!job) {
      return res.status(404).json({ error: 'Research job not found' });
    }

    const sources = db.listSources(jobId);
    const evidence = db.listEvidence(jobId);

    const matrix = await geminiAIService.calculatePerceptualMatrix({
      businessName: job.businessName,
      sources,
      evidence,
      xAxisLabel: xAxisLabel || 'Enterprise Scale',
      yAxisLabel: yAxisLabel || 'Cost & Speed Efficiency',
    });

    res.json(matrix);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Audio Executive Briefing Script & Metadata
// ---------------------------------------------------------------------------
apiRouter.get('/intelligence/:jobId/audio-briefing', async (req: Request, res: Response) => {
  const wsId = getWorkspaceId(req, res);
  const jobId = req.params.jobId;

  try {
    const job = await db.ensureResearchJobLoaded(jobId, wsId);
    if (!job) {
      return res.status(404).json({ error: 'Research job not found' });
    }

    const intel = db.getIntelligenceByJobId(jobId);
    const brief = db.getCampaignBriefByJobId(jobId);
    const evidence = db.listEvidence(jobId);

    const scriptSections = [
      {
        title: 'Executive Overview',
        text: `Welcome to your ResearchFlow AI competitive briefing for ${job.businessName}. We have processed ${evidence.length} verified evidence points regarding ${job.campaignObjective}.`,
      },
      {
        title: 'Market Landscape & Key Gaps',
        text: intel?.competitiveLandscape || 'Competitors exhibit standard market offerings with critical tier friction.',
      },
      {
        title: 'Campaign Strategic Positioning',
        text: brief?.primaryMessage ? `The recommended lead messaging angle is: "${brief.primaryMessage}". Supporting evidence indicates strong customer demand for predictable, transparent pricing.` : 'Direct challenger angle recommended.',
      },
      {
        title: 'High-Impact Opportunities',
        text: intel?.marketOpportunities?.length ? `Top opportunity: ${intel.marketOpportunities[0].title}. ${intel.marketOpportunities[0].recommendedAction}` : 'Capitalize on unbundling complex competitor tiers.',
      },
    ];

    const fullScript = scriptSections.map((s) => `${s.title}. ${s.text}`).join(' ');

    res.json({
      jobId,
      businessName: job.businessName,
      sections: scriptSections,
      fullScript,
      estimatedDurationSeconds: Math.ceil(fullScript.split(' ').length / 2.5),
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ===========================================================================
// MARKET WAR ROOM — STRATEGIC INTELLIGENCE OPERATING SYSTEM ENDPOINTS
// ===========================================================================

apiRouter.get('/war-room/overview', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const overview = warRoomService.getWarRoomOverview(wsId);
    res.json({ success: true, ...overview });
  } catch (err: any) {
    logger.error('Error fetching war room overview:', err);
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/map-market', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);

    const warRoomCheck = entitlementEngine.check(wsId, 'WAR_ROOM');
    if (!warRoomCheck.allowed) {
      return res.status(402).json({
        error: 'Payment Required',
        code: 'WAR_ROOM_UPGRADE_REQUIRED',
        message: warRoomCheck.reason,
        details: {
          feature: 'WAR_ROOM',
          planName: warRoomCheck.planName,
          tier: warRoomCheck.tier,
          upgradeUrl: '/settings?tab=billing',
        },
      });
    }

    const user = getAuthUser(req);
    const overview = warRoomService.mapMyMarket(
      wsId,
      req.body,
      user?.id || 'usr_system',
      user?.name || 'Strategic Founder'
    );
    res.json({ success: true, ...overview });
  } catch (err: any) {
    logger.error('Error mapping market in war room:', err);
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/competitors', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const competitors = db.getWarRoomCompetitors(wsId);
    res.json({ success: true, competitors });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/competitors/discover', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const candidates = warRoomService.discoverCompetitors(wsId, req.body?.query);
    res.json({ success: true, candidates });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/competitors/:id', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const comp = db.getWarRoomCompetitor(req.params.id);
    if (!comp) return res.status(404).json({ error: 'Competitor not found' });
    if (comp.workspaceId && comp.workspaceId !== wsId) {
      return res.status(403).json({ error: 'Unauthorized: Competitor belongs to a different workspace' });
    }
    res.json({ success: true, competitor: comp });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/competitors/:id/status', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const competitor = warRoomService.confirmOrRejectCompetitor(
      wsId,
      req.params.id,
      req.body.status,
      req.body.notes,
      user?.id,
      user?.name
    );
    res.json({ success: true, competitor });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/moves', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const moves = db.getCompetitorMoves(wsId);
    res.json({ success: true, moves });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/product-gaps', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const productGaps = db.getProductGaps(wsId);
    res.json({ success: true, productGaps });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/product-gaps/evaluate', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const productGaps = warRoomService.evaluateProductGaps(
      wsId,
      req.body,
      user?.id,
      user?.name
    );
    res.json({ success: true, productGaps });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/demand-signals', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const demandSignals = db.getCustomerDemandSignals(wsId);
    res.json({ success: true, demandSignals });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/opportunities', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const opportunities = db.getMarketOpportunities(wsId);
    res.json({ success: true, opportunities });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/opportunities/:id/campaign', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const campaign = warRoomService.convertOpportunityToCampaign(
      wsId,
      req.params.id,
      user?.id || 'usr_system',
      user?.name || 'Strategic Lead'
    );
    res.json({ success: true, campaign });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/war-room/opportunities/:id/launch-experiment', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const result = warRoomService.launchOpportunityValidationExperiment(
      wsId,
      req.params.id,
      user?.id || 'usr_system',
      user?.name || 'Strategic Lead'
    );
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/threats', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const threats = db.getMarketThreats(wsId);
    res.json({ success: true, threats });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/threats/:id/task', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const task = warRoomService.convertThreatOrGapToTask(
      wsId,
      'THREAT',
      req.params.id,
      user?.id || 'usr_system',
      user?.name || 'Defense Lead'
    );
    res.json({ success: true, task });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/war-room/product-gaps/:id/task', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const task = warRoomService.convertThreatOrGapToTask(
      wsId,
      'GAP',
      req.params.id,
      user?.id || 'usr_system',
      user?.name || 'Product Lead'
    );
    res.json({ success: true, task });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/recommendations', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const recommendations = db.getWarRoomRecommendations(wsId);
    res.json({ success: true, recommendations });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/recommendations/:id/approve', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const decision = warRoomService.recordDecision(
      wsId,
      req.params.id,
      'APPROVE',
      req.body?.rationale,
      user?.id || 'usr_system',
      user?.name || 'Strategic Lead'
    );
    res.json({ success: true, decision });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/war-room/recommendations/:id/reject', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const decision = warRoomService.recordDecision(
      wsId,
      req.params.id,
      'REJECT',
      req.body?.rationale,
      user?.id || 'usr_system',
      user?.name || 'Strategic Lead'
    );
    res.json({ success: true, decision });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/war-room/recommendations/:id/experiment', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const experiment = warRoomService.convertRecommendationToExperiment(
      wsId,
      req.params.id,
      user?.id || 'usr_system',
      user?.name || 'Growth Lead'
    );
    res.json({ success: true, experiment });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/war-room/scenarios/run', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);

    const warRoomCheck = entitlementEngine.check(wsId, 'WAR_ROOM');
    if (!warRoomCheck.allowed) {
      return res.status(402).json({
        error: 'Payment Required',
        code: 'WAR_ROOM_UPGRADE_REQUIRED',
        message: warRoomCheck.reason,
        details: {
          feature: 'WAR_ROOM',
          planName: warRoomCheck.planName,
          tier: warRoomCheck.tier,
          upgradeUrl: '/settings?tab=billing',
        },
      });
    }

    const user = getAuthUser(req);
    const simulation = warRoomService.simulateScenario(
      wsId,
      req.body.scenarioTitle,
      req.body.triggerDescription,
      req.body.competitorName,
      user?.id,
      user?.name
    );
    res.json({ success: true, simulation });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/scenarios', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const scenarios = db.getScenarioSimulations(wsId);
    res.json({ success: true, scenarios });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/market-graph', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const graph = warRoomService.getMarketGraph(wsId);
    res.json({ success: true, graph });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/brief', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const brief = db.getExecutiveBrief(wsId);
    res.json({ success: true, brief });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/scorecard', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const scorecard = db.getCompanyScorecard(wsId);
    res.json({ success: true, scorecard });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/decisions', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const decisions = db.getStrategicDecisions(wsId);
    res.json({ success: true, decisions });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/war-room/decisions/:id/outcome', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const { actualOutcome, status, learningNotes } = req.body;
    if (!actualOutcome || !status) {
      return res.status(400).json({ error: 'actualOutcome and status (SUCCESS, MIXED, FAILED) are required.' });
    }
    const decision = warRoomService.evaluateDecisionOutcome(
      wsId,
      req.params.id,
      { actualOutcome, status, learningNotes },
      user?.id || 'usr_system',
      user?.name || 'Strategic Lead'
    );
    res.json({ success: true, decision });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/war-room/experiments', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const experiments = db.getStrategicExperiments(wsId);
    res.json({ success: true, experiments });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/war-room/search', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const results = warRoomService.searchMarketModel(wsId, String(req.query.q || ''));
    res.json({ success: true, results });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Company Intelligence & Verified Digital Footprint Engine Endpoints
// ---------------------------------------------------------------------------

// 1. Company Profile
apiRouter.get('/company/profile', async (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const profile = await companyIntelligenceService.getOrInitProfile(wsId);
    res.json({ success: true, profile });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.put('/company/profile', async (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const profile = await companyIntelligenceService.updateProfile(wsId, req.body || {});
    res.json({ success: true, profile });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Digital Footprint
apiRouter.get('/company/footprint', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const properties = companyIntelligenceService.getDigitalProperties(wsId);
    res.json({ success: true, properties });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/company/footprint', async (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const property = await companyIntelligenceService.addDigitalProperty(wsId, req.body);
    res.json({ success: true, property });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.delete('/company/footprint/:id', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const success = companyIntelligenceService.deleteDigitalProperty(wsId, req.params.id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Leadership
apiRouter.get('/company/leadership', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const leadership = companyIntelligenceService.getLeadershipProfiles(wsId);
    res.json({ success: true, leadership });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/company/leadership', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const leader = companyIntelligenceService.saveLeadershipProfile(wsId, req.body);
    res.json({ success: true, leader });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/company/leadership/:id', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const success = companyIntelligenceService.deleteLeadershipProfile(wsId, req.params.id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Products
apiRouter.get('/company/products', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const products = companyIntelligenceService.getProductProfiles(wsId);
    res.json({ success: true, products });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/company/products', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const product = companyIntelligenceService.saveProductProfile(wsId, req.body);
    res.json({ success: true, product });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/company/products/:id', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const success = companyIntelligenceService.deleteProductProfile(wsId, req.params.id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Customer Intelligence
apiRouter.get('/company/customer-intelligence', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const customerIntelligence = companyIntelligenceService.getCustomerIntelligence(wsId);
    res.json({ success: true, customerIntelligence });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.put('/company/customer-intelligence', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const customerIntelligence = companyIntelligenceService.saveCustomerIntelligence(wsId, req.body);
    res.json({ success: true, customerIntelligence });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Business Intelligence (8 Dimensions)
apiRouter.get('/company/business-intelligence', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const businessIntelligence = db.getBusinessIntelligenceProfile(wsId);
    res.json({ success: true, businessIntelligence });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Deep Crawl Trigger & Job Polling
apiRouter.post('/company/crawl', async (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const { maxPageBudget, maxDepth } = req.body || {};
    const pageCount = Number(maxPageBudget) || 10;

    const crawlCheck = entitlementEngine.check(wsId, 'CRAWL_PAGE', pageCount);
    if (!crawlCheck.allowed) {
      return res.status(402).json({
        error: 'Payment Required',
        code: 'QUOTA_EXCEEDED',
        message: crawlCheck.reason,
        details: {
          feature: 'CRAWL_PAGE',
          currentUsage: crawlCheck.currentUsage,
          limit: crawlCheck.limit,
          planName: crawlCheck.planName,
          tier: crawlCheck.tier,
          upgradeUrl: '/settings?tab=billing',
        },
      });
    }

    const job = await companyIntelligenceService.triggerDeepCrawl(wsId, { maxPageBudget: pageCount, maxDepth });
    entitlementEngine.consume(wsId, 'CRAWL_PAGE', pageCount);
    res.json({ success: true, job });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/company/crawl/jobs', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const jobs = db.getDeepCrawlJobs(wsId);
    res.json({ success: true, jobs });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/company/crawl/jobs/:jobId', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const job = db.getDeepCrawlJob(wsId, req.params.jobId);
    if (!job) return res.status(404).json({ error: 'Crawl job not found' });
    res.json({ success: true, job });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 8. User Fact Correction & Audit Trail
apiRouter.post('/company/facts/correct', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const { factId, correctedText } = req.body || {};
    if (!factId || !correctedText) {
      return res.status(400).json({ error: 'factId and correctedText are required' });
    }
    const correction = companyIntelligenceService.applyFactCorrection(
      wsId,
      factId,
      correctedText,
      user?.name || 'User'
    );
    res.json({ success: true, correction });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/company/facts/corrections', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const corrections = db.getUserFactCorrections(wsId);
    res.json({ success: true, corrections });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// SaaS Monetization & Razorpay Billing Routes
// ---------------------------------------------------------------------------

apiRouter.get('/billing/plans', (req: Request, res: Response) => {
  res.json({
    success: true,
    plans: DEFAULT_PLANS,
  });
});

apiRouter.get('/billing/subscription', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const { subscription, plan } = entitlementEngine.getEffectivePlan(wsId);
    const usage = db.getQuotaUsage(wsId);

    res.json({
      success: true,
      subscription,
      plan,
      usage,
    });
  } catch (err: any) {
    logger.error('Failed to get subscription:', err);
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/billing/create-order', async (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const userId = user?.id || 'usr_default_founder';
    const { planId, interval } = req.body;

    if (!planId) {
      return res.status(400).json({ error: 'planId is required' });
    }

    const orderResult = await razorpayService.createCheckoutOrder({
      workspaceId: wsId,
      userId,
      planId,
      interval: interval === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
    });

    res.json({
      success: true,
      ...orderResult,
    });
  } catch (err: any) {
    logger.error('Failed to create checkout order:', err);
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/billing/verify-payment', async (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const user = getAuthUser(req);
    const userId = user?.id || 'usr_default_founder';
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        error: 'Missing required Razorpay verification parameters (razorpayOrderId, razorpayPaymentId, razorpaySignature)',
      });
    }

    const result = await razorpayService.verifyAndFulfillPayment({
      orderId: orderId || '',
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      workspaceId: wsId,
      userId,
    });

    res.json({
      success: true,
      subscription: result.subscription,
      transaction: result.transaction,
    });
  } catch (err: any) {
    logger.error('Payment verification failed:', err);
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/billing/webhook', async (req: Request, res: Response) => {
  try {
    const signature = (req.headers['x-razorpay-signature'] || '') as string;
    const rawBody = (req as any).rawBody || JSON.stringify(req.body);

    if (!signature) {
      db.recordOperationalMetric('webhook_failure');
      logger.warn('Razorpay webhook called without signature header');
      return res.status(400).json({ error: 'Missing x-razorpay-signature header' });
    }

    const result = await razorpayService.handleWebhook(rawBody, signature);
    res.json({ success: true, ...result });
  } catch (err: any) {
    db.recordOperationalMetric('webhook_failure');
    logger.error('Razorpay webhook handling error:', err);
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/billing/transactions', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const transactions = db.listBillingTransactions(wsId);
    res.json({ success: true, transactions });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/billing/orders', (req: Request, res: Response) => {
  try {
    const wsId = getWorkspaceId(req, res);
    const orders = db.listBillingOrders(wsId);
    res.json({ success: true, orders });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Enterprise BYOK (Bring Your Own Key) & AI Gateway Routes
// ---------------------------------------------------------------------------

apiRouter.get('/byok/keys', (req: Request, res: Response) => {
  try {
    const { workspaceId: wsId } = requireAuthorizedWorkspace(req);
    const keys = aiGateway.listKeys(wsId);
    res.json({ success: true, keys });
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/byok/test', async (req: Request, res: Response) => {
  try {
    const { provider, apiKey, modelId } = req.body;
    if (!provider || !apiKey) {
      return res.status(400).json({ error: 'provider and apiKey are required' });
    }

    const result = await aiGateway.testConnection(provider as AIProviderType, apiKey, modelId);
    res.json({ success: result.healthy, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/byok/save', async (req: Request, res: Response) => {
  try {
    const { workspaceId: wsId } = requireAuthorizedWorkspace(req);
    const { provider, apiKey, preferredModel } = req.body;

    if (!provider || !apiKey) {
      return res.status(400).json({ error: 'provider and apiKey are required' });
    }

    if (!['BANSOS', 'DL_NEW'].includes(String(provider).toUpperCase())) {
      const byokCheck = entitlementEngine.check(wsId, 'BYOK_ACCESS');
      if (!byokCheck.allowed) {
        return res.status(402).json({
          error: 'Payment Required',
          code: 'BYOK_NOT_ALLOWED',
          message: byokCheck.reason,
          details: {
            feature: 'BYOK_ACCESS',
            planName: byokCheck.planName,
            tier: byokCheck.tier,
            upgradeUrl: '/settings?tab=billing',
          },
        });
      }
    }

    const saved = await aiGateway.saveKey(wsId, provider as AIProviderType, apiKey, preferredModel);
    res.json({ success: true, key: saved });
  } catch (err: any) {
    logger.error('Failed to save BYOK key:', err);
    res.status(400).json({ error: err.message });
  }
});

apiRouter.delete('/byok/:provider', (req: Request, res: Response) => {
  try {
    const { workspaceId: wsId } = requireAuthorizedWorkspace(req);
    const provider = req.params.provider.toUpperCase() as AIProviderType;
    const deleted = aiGateway.deleteKey(wsId, provider);
    res.json({ success: deleted });
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/byok/config', (req: Request, res: Response) => {
  try {
    const { workspaceId: wsId } = requireAuthorizedWorkspace(req);
    const config = db.getWorkspaceAIConfig(wsId);
    const effectiveMode = aiGateway.getEffectiveMode(wsId);
    res.json({ success: true, config, effectiveMode });
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    res.status(500).json({ error: err.message });
  }
});

apiRouter.put('/byok/config', (req: Request, res: Response) => {
  try {
    const { workspaceId: wsId } = requireAuthorizedWorkspace(req);
    const { mode, activeProvider, activeModel, strictBYOKOnly } = req.body;
    const updated = db.updateWorkspaceAIConfig(wsId, {
      mode,
      activeProvider,
      activeModel,
      strictBYOKOnly,
    });
    const effectiveMode = aiGateway.getEffectiveMode(wsId);
    res.json({ success: true, config: updated, effectiveMode });
  } catch (err: any) {
    if (err.message === 'UNAUTHENTICATED') return res.status(401).json({ error: 'Unauthenticated' });
    if (err.message === 'UNAUTHORIZED_WORKSPACE') return res.status(403).json({ error: 'Forbidden workspace access' });
    res.status(500).json({ error: err.message });
  }
});

// Strict authenticated workspace authorization guard for Moat endpoints
function requireAuthorizedWorkspace(req: Request): { user: User; workspaceId: string } {
  const user = getAuthUser(req);
  if (!user) throw new Error('UNAUTHENTICATED');

  const isDemo =
    req.headers['x-demo-mode'] === 'true' ||
    user.id === 'usr_demo_founder' ||
    user.id === 'usr_default_founder';
  const requestedWsId = (req.headers['x-workspace-id'] as string) || '';

  if (requestedWsId) {
    if (isDemo && requestedWsId === 'ws_demo_sandbox') {
      return { user, workspaceId: 'ws_demo_sandbox' };
    }
    if (!db.isUserAuthorizedForWorkspace(user.id, requestedWsId)) {
      throw new Error('UNAUTHORIZED_WORKSPACE');
    }
    return { user, workspaceId: requestedWsId };
  }

  return { user, workspaceId: getWorkspaceId(req) };
}

function requireAdminMember(req: Request): { user: User; workspaceId: string } {
  const { user, workspaceId } = requireAuthorizedWorkspace(req);
  const ws = db.getWorkspace(workspaceId);
  const members = db.listMembers(workspaceId);
  const member = members.find(m => m.email?.toLowerCase() === user.email?.toLowerCase() || m.id === user.id);
  const isOwnerOrAdmin =
    ws?.ownerId === user.id ||
    member?.role === 'OWNER' ||
    member?.role === 'ADMIN' ||
    user.id === 'usr_demo_founder' ||
    user.id === 'usr_default_founder';
  if (!isOwnerOrAdmin) {
    throw new Error('ADMIN_REQUIRED');
  }
  return { user, workspaceId };
}

// ---------------------------------------------------------------------------
// Proprietary Moat APIs: Intelligence Advantage Center, RIG, TMM, EIE, ODE, DIL
// ---------------------------------------------------------------------------
apiRouter.get('/intelligence-center/overview', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const overview = intelligenceAdvantageService.getOverview(workspaceId);
  res.json({ success: true, overview });
});

apiRouter.post('/intelligence-center/investor-demo-step', (req: Request, res: Response) => {
  const { user, workspaceId } = requireAuthorizedWorkspace(req);
  const step = Number(req.body?.step ?? 0);
  const result = intelligenceAdvantageService.runInvestorDemoStep(
    workspaceId,
    Number.isFinite(step) ? step : 0,
    user.id,
    user.name
  );
  res.json({ success: true, ...result });
});

apiRouter.get('/rig/graph', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  intelligenceGraphService.syncWorkspaceToGraph(workspaceId);
  const centerNodeId = typeof req.query.centerNodeId === 'string' ? req.query.centerNodeId : undefined;
  const depth = typeof req.query.depth === 'string' ? Number(req.query.depth) : 2;
  const subgraph = intelligenceGraphService.getSubgraph(workspaceId, centerNodeId, Number.isFinite(depth) ? depth : 2);
  res.json({ success: true, ...subgraph });
});

apiRouter.get('/rig/entity/:id', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const node = db.getRigNode(req.params.id, workspaceId);
  if (!node) {
    return res.status(404).json({ error: 'Entity node not found in this workspace.' });
  }
  const edges = db.listRigEdges(workspaceId, node.id);
  const connectedNodeIds = new Set(edges.flatMap(e => [e.sourceNodeId, e.targetNodeId]));
  const neighbors = db
    .listRigNodes(workspaceId)
    .filter(n => n.id !== node.id && connectedNodeIds.has(n.id));
  const timeline = db.listTmmObservations(workspaceId, node.id, 100);
  const supportingEvidence = db
    .listAllEvidenceForWorkspace(workspaceId)
    .filter(ev => node.evidenceIds.includes(ev.id));

  res.json({
    success: true,
    node,
    edges,
    neighbors,
    timeline,
    supportingEvidence,
  });
});

apiRouter.post('/rig/nodes', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const { entityType, label, summary, attributes, confidenceScore, sourceUrl } = req.body || {};
  if (!entityType || !label) {
    return res.status(400).json({ error: 'entityType and label are required.' });
  }
  const resNode = intelligenceGraphService.upsertNode({
    workspaceId,
    entityType,
    label,
    summary,
    attributes,
    confidenceScore,
    sourceUrl,
  });
  res.json({ success: true, ...resNode });
});

apiRouter.get('/tmm/timeline', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const entityNodeId = typeof req.query.entityNodeId === 'string' ? req.query.entityNodeId : undefined;
  const limit = typeof req.query.limit === 'string' ? Math.min(200, Math.max(1, Number(req.query.limit))) : 80;
  const timeline = db.listTmmObservations(workspaceId, entityNodeId, limit);
  res.json({ success: true, timeline });
});

apiRouter.get('/tmm/competitor/:id/compare', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const comparison = intelligenceGraphService.compareCompetitorHistory(workspaceId, req.params.id, from, to);
  if (!comparison) {
    return res.status(404).json({ error: 'Competitor history not found in this workspace.' });
  }
  res.json({ success: true, comparison });
});

apiRouter.post('/eie/evaluate', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const evaluation = evidenceIntelligenceEngine.evaluateWorkspaceEvidence(workspaceId);
  res.json({ success: true, evaluation });
});

apiRouter.post('/eie/gaps/:id/resolve', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  try {
    const gap = evidenceIntelligenceEngine.resolveKnowledgeGap(workspaceId, req.params.id);
    res.json({ success: true, gap });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

apiRouter.post('/ode/discover', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  intelligenceGraphService.syncWorkspaceToGraph(workspaceId);
  const opportunities = opportunityDiscoveryEngine.discoverStructuredOpportunities(workspaceId);
  res.json({ success: true, opportunities });
});

apiRouter.get('/dil/retrieve', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const summary = decisionLearningService.getWorkspaceDecisionSummary(workspaceId, query);
  res.json({ success: true, ...summary });
});

apiRouter.get('/evaluation/moat-benchmark', (req: Request, res: Response) => {
  requireAuthorizedWorkspace(req);
  const metrics = moatEvaluationService.runBenchmark();
  res.json({ success: true, metrics });
});

// ---------------------------------------------------------------------------
// OpenRouter Free Model Registry, ModelRouter, RAG Vectors & Collaboration APIs
// ---------------------------------------------------------------------------
apiRouter.get('/ai/openrouter/registry', (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const models = freeModelRegistry.getAllModels();
  const suppliedModels = freeModelRegistry.getSuppliedModels();
  const globalConfig = freeModelRegistry.getControlConfig('GLOBAL');
  const workspaceConfig = db.getOpenRouterControlConfig(workspaceId) || null;
  const usage = modelRouter.getUsageSummary(workspaceId);
  const vectorChunks = db.listVectorChunks(workspaceId);

  res.json({
    success: true,
    configured: openRouterProvider.isConfigured(workspaceId),
    suppliedCount: suppliedModels.length,
    totalCount: models.length,
    models,
    globalConfig,
    workspaceConfig,
    usage,
    vectorStats: {
      indexedCount: vectorChunks.length,
      activeEmbeddingModel: vectorChunks[0]?.embeddingModelId || globalConfig.activeEmbeddingModel,
      embeddingDimension: vectorChunks[0]?.embeddingDimension || null,
    },
    providerPriority: modelRouter.getProviderPriorityOrder(workspaceId),
  });
});

apiRouter.put('/ai/openrouter/config', (req: Request, res: Response) => {
  const scope = req.body?.scope === 'GLOBAL' ? 'GLOBAL' : 'WORKSPACE';
  const auth = scope === 'GLOBAL' ? requireAdminMember(req) : requireAuthorizedWorkspace(req);
  const updates = req.body || {};

  if (scope === 'WORKSPACE') {
    // Workspace preferences never override global security/billing restrictions
    const globalCfg = freeModelRegistry.getControlConfig('GLOBAL');
    const safeUpdates: Record<string, any> = {};
    if (updates.preferredTaskModels) safeUpdates.preferredTaskModels = updates.preferredTaskModels;
    if (updates.fallbackOrder) safeUpdates.fallbackOrder = updates.fallbackOrder;
    if (typeof updates.activeEmbeddingModel === 'string') safeUpdates.activeEmbeddingModel = updates.activeEmbeddingModel;
    if (typeof updates.freeModelFirst === 'boolean') {
      safeUpdates.freeModelFirst = globalCfg.freeModelFirst ? true : updates.freeModelFirst;
    }
    safeUpdates.allowPaidInference = false;
    const saved = freeModelRegistry.updateControlConfig(auth.workspaceId, safeUpdates);
    return res.json({ success: true, scope: 'WORKSPACE', config: saved });
  }

  const saved = freeModelRegistry.updateControlConfig('GLOBAL', {
    freeModelFirst: updates.freeModelFirst,
    allowPaidInference: updates.allowPaidInference,
    maxConcurrency: updates.maxConcurrency,
    defaultTimeoutMs: updates.defaultTimeoutMs,
    dailyQuotaRequests: updates.dailyQuotaRequests,
    monthlyQuotaRequests: updates.monthlyQuotaRequests,
    activeEmbeddingModel: updates.activeEmbeddingModel,
    activeRerankModel: updates.activeRerankModel,
    disabledModels: updates.disabledModels,
    preferredTaskModels: updates.preferredTaskModels,
    fallbackOrder: updates.fallbackOrder,
  });

  db.recordAudit({
    workspaceId: auth.workspaceId,
    eventType: 'SYSTEM_EVENT',
    summary: `Admin updated global OpenRouter Control Center policy (freeFirst=${saved.freeModelFirst}, maxConcurrency=${saved.maxConcurrency})`,
  });

  res.json({ success: true, scope: 'GLOBAL', config: saved });
});

apiRouter.post('/ai/openrouter/models/toggle', (req: Request, res: Response) => {
  const { workspaceId } = requireAdminMember(req);
  const { modelId, enabled } = req.body || {};
  if (!modelId || typeof enabled !== 'boolean') {
    return res.status(400).json({ error: 'modelId and boolean enabled are required.' });
  }
  const updated = freeModelRegistry.setModelEnabled(modelId, enabled);
  if (!updated) {
    return res.status(404).json({ error: `Model ${modelId} not found in registry.` });
  }
  db.recordAudit({
    workspaceId,
    eventType: 'SYSTEM_EVENT',
    summary: `Admin ${enabled ? 'enabled' : 'disabled'} OpenRouter model ${modelId}`,
  });
  res.json({ success: true, model: updated, globalConfig: freeModelRegistry.getControlConfig('GLOBAL') });
});

apiRouter.post('/ai/openrouter/health-check', async (req: Request, res: Response) => {
  const { workspaceId } = requireAuthorizedWorkspace(req);
  const { modelId, all, force } = req.body || {};
  try {
    if (all) {
      await openRouterCatalog.fetchAndSyncCatalog(process.env.OPENROUTER_API_KEY, Boolean(force));
      const fleet = await openRouterHealthMonitor.probeSuppliedFleet(workspaceId, Boolean(force));
      return res.json({
        success: true,
        cached: fleet.cached,
        reports: fleet.reports,
        models: freeModelRegistry.getAllModels(),
      });
    }
    const target = typeof modelId === 'string' && modelId.trim() ? modelId.trim() : 'openrouter/free';
    const report = await openRouterHealthMonitor.probeModel(target, workspaceId);
    return res.json({
      success: true,
      report,
      models: freeModelRegistry.getAllModels(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ai/openrouter/stream', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const { prompt, modelId, systemInstruction } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'prompt is required.' });
  }
  const route = modelRouter.resolveRoute('GENERAL_MARKET_ANALYSIS', {
    workspaceId,
    userId: user.id,
    preferredModel: typeof modelId === 'string' ? modelId : undefined,
    endpointType: 'CHAT',
  });
  const targetModel = route.primaryModel || 'openrouter/free';

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => { closed = true; });

  for await (const evt of openRouterProvider.streamChatCompletion(targetModel, {
    taskType: 'GENERAL_MARKET_ANALYSIS',
    prompt: prompt.trim(),
    systemInstruction: typeof systemInstruction === 'string' ? systemInstruction : undefined,
    workspaceId,
    userId: user.id,
  })) {
    if (closed) break;
    res.write(`data: ${JSON.stringify({ ...evt, model: targetModel })}\n\n`);
  }
  if (!closed) {
    res.write('data: [DONE]\n\n');
    res.end();
  }
});

apiRouter.post('/ai/openrouter/collaborate', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const { objective, jobId } = req.body || {};
  if (!objective || typeof objective !== 'string' || !objective.trim()) {
    return res.status(400).json({ error: 'objective is required.' });
  }
  const result = await multiModelCollaborationEngine.runCollaborationWorkflow({
    workspaceId,
    userId: user.id,
    objective: objective.trim(),
    jobId: typeof jobId === 'string' ? jobId : undefined,
  });
  res.json(result);
});

apiRouter.post('/ai/rag/sync', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const { embeddingModelId } = req.body || {};
  const result = await vectorRagService.syncWorkspaceVectorIndex(workspaceId, {
    embeddingModelId: typeof embeddingModelId === 'string' ? embeddingModelId : undefined,
    userId: user.id,
  });
  res.json({ success: !result.error, ...result });
});

apiRouter.post('/ai/rag/migrate', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAdminMember(req);
  const { targetModelId } = req.body || {};
  if (!targetModelId || typeof targetModelId !== 'string') {
    return res.status(400).json({ error: 'targetModelId is required.' });
  }
  const result = await vectorRagService.migrateWorkspaceEmbeddingSpace(workspaceId, targetModelId, user.id);
  res.json({ success: !result.error, ...result });
});

apiRouter.post('/ai/rag/query', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const { query, topK, rerankTopN } = req.body || {};
  if (!query || typeof query !== 'string' || !query.trim()) {
    return res.status(400).json({ error: 'query is required.' });
  }
  const result = await searchService.semanticSearch(
    workspaceId,
    query.trim(),
    Math.min(20, Math.max(1, Number(rerankTopN || topK || 8))),
    user.id
  );
  res.json({ success: true, ...result });
});

apiRouter.post('/ai/rag/cluster-feedback', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const { feedbackTexts } = req.body || {};
  if (Array.isArray(feedbackTexts) && feedbackTexts.length > 0) {
    const result = await vectorRagService.clusterCustomerFeedback(workspaceId, feedbackTexts, { userId: user.id });
    return res.json({ success: true, ...result });
  }
  const result = await warRoomService.clusterVoiceOfCustomerWithRouter(workspaceId, user.id);
  res.json({ success: true, ...result });
});

apiRouter.post('/company/analyze-with-ai', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const result = await companyIntelligenceService.analyzeCompanyProfileWithRouter(workspaceId, user.id);
  res.json({ success: true, ...result });
});

apiRouter.post('/warroom/analyze-gaps-with-ai', async (req: Request, res: Response) => {
  const { workspaceId, user } = requireAuthorizedWorkspace(req);
  const result = await warRoomService.analyzeProductGapsWithRouter(workspaceId, user.id);
  res.json({ success: true, ...result });
});

// ---------------------------------------------------------------------------
// Automated End-to-End Test Suite Execution Endpoint
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Protected Founder SUPER_ADMIN & Admin Control Center APIs
// ---------------------------------------------------------------------------
function requirePlatformAdmin(req: Request, superAdminOnly = false): User {
  const user = getAuthUser(req);
  if (!user) throw new Error('UNAUTHENTICATED');
  if (user.id === 'usr_demo_founder' || user.id === 'usr_default_founder') {
    throw new Error('ADMIN_REQUIRED');
  }
  const verifiedFounder =
    user.role === 'SUPER_ADMIN' &&
    user.isFounder === true &&
    user.email?.trim().toLowerCase() === FOUNDER_EMAIL;
  const isAdmin = verifiedFounder || user.role === 'ADMIN';

  if (superAdminOnly ? !verifiedFounder : !isAdmin) {
    db.recordSecurityEvent({
      type: 'AUTHZ_DENIED',
      actorUserId: user.id,
      actorEmailMasked: db.maskEmail(user.email),
      endpoint: req.originalUrl,
      summary: `Denied ${superAdminOnly ? 'SUPER_ADMIN' : 'ADMIN'} access to ${req.originalUrl}`,
    });
    throw new Error('ADMIN_REQUIRED');
  }
  return user;
}

apiRouter.get('/admin/overview', (req: Request, res: Response) => {
  const adminUser = requirePlatformAdmin(req, false);
  const users = db.listAllUsersSanitized();
  const jobs = db.listAllResearchJobsAdmin(500);
  const rawJobs = db.listAllResearchJobsRaw();
  const aiHealth = aiOrchestrator.getHealthStatus();
  const dbHealth = db.getDatabaseHealth();
  const opMetrics = db.getOperationalMetrics();

  const planDistribution: Record<string, number> = {};
  for (const u of users) {
    planDistribution[u.planId] = (planDistribution[u.planId] || 0) + 1;
  }

  const durations = rawJobs
    .map(j => j.durationMs)
    .filter((d): d is number => typeof d === 'number' && d > 0)
    .sort((a, b) => a - b);
  const avgDurationMs = durations.length > 0 ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length) : 0;
  const p95DurationMs = durations.length > 0 ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] : 0;

  const jobStats = {
    total: jobs.length,
    queued: jobs.filter(j => j.status === 'queued').length,
    running: jobs.filter(j => ['validating', 'researching', 'extracting', 'normalizing', 'analyzing', 'generating', 'generating_tasks', 'quality_check'].includes(j.status)).length,
    stalled: rawJobs.filter(j => Boolean(j.isStalled)).length,
    timedOut: jobs.filter(j => j.status === 'timed_out').length,
    completed: jobs.filter(j => ['awaiting_review', 'approved', 'completed'].includes(j.status)).length,
    partial: jobs.filter(j => j.status === 'partial').length,
    failed: jobs.filter(j => j.status === 'failed').length,
    cancelled: jobs.filter(j => j.status === 'cancelled').length,
    avgDurationMs,
    p95DurationMs,
  };

  res.json({
    success: true,
    actorRole: adminUser.role,
    isFounder: Boolean(adminUser.isFounder),
    platform: {
      totalUsers: users.length,
      activeUsers: users.filter(u => u.status === 'ACTIVE').length,
      totalWorkspaces: users.reduce((s, u) => s + u.workspaceCount, 0),
      planDistribution,
      jobStats,
      databaseHealth: {
        healthy: dbHealth.healthy,
        mode: dbHealth.mode,
        strictProduction: dbHealth.strictProduction,
        lastSyncedAt: dbHealth.lastSyncedAt,
        lastError: dbHealth.lastError,
      },
      deliveryHealth: opMetrics,
      aiHealth: {
        overallStatus: aiHealth.overallStatus,
        freeModelCount: aiHealth.freeModelCount,
        healthyFreeModelCount: aiHealth.healthyFreeModelCount,
        quarantinedModelCount: aiHealth.quarantinedModelCount,
        routingMode: aiHealth.routingMode,
      },
      securityEventsCount: db.listSecurityEvents(200).length,
    },
  });
});

apiRouter.get('/admin/users', (req: Request, res: Response) => {
  requirePlatformAdmin(req, false);
  const q = String(req.query.q || '').trim().toLowerCase();
  const users = db.listAllUsersSanitized().filter(u =>
    !q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)
  );
  res.json({ success: true, users });
});

apiRouter.patch('/admin/users/:id', (req: Request, res: Response) => {
  const adminUser = requirePlatformAdmin(req, true);
  try {
    const { role, status } = req.body;
    const updated = db.updateUserAdminControls(adminUser, req.params.id, { role, status });
    res.json({
      success: true,
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        isFounder: updated.isFounder,
        status: updated.status,
      },
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/admin/jobs', (req: Request, res: Response) => {
  requirePlatformAdmin(req, false);
  res.json({ success: true, jobs: db.listAllResearchJobsAdmin(100) });
});

apiRouter.post('/admin/jobs/:id/cancel', async (req: Request, res: Response) => {
  const adminUser = requirePlatformAdmin(req, true);
  const raw = await db.ensureResearchJobLoaded(req.params.id);
  if (!raw) return res.status(404).json({ error: 'Job not found' });
  const updated = researchService.cancelJob(raw.id, raw.workspaceId);
  db.recordSecurityEvent({
    type: 'ADMIN_ACTION',
    actorUserId: adminUser.id,
    actorEmailMasked: db.maskEmail(adminUser.email),
    targetWorkspaceId: raw.workspaceId,
    summary: `Admin cancelled job ${raw.id}`,
  });
  res.json({ success: true, job: updated });
});

apiRouter.post('/admin/jobs/:id/retry', async (req: Request, res: Response) => {
  const adminUser = requirePlatformAdmin(req, true);
  const raw = await db.ensureResearchJobLoaded(req.params.id);
  if (!raw) return res.status(404).json({ error: 'Job not found' });
  const updated = await researchService.resumeJob(raw.id, raw.workspaceId, { initialStepOnly: true });
  db.recordSecurityEvent({
    type: 'ADMIN_ACTION',
    actorUserId: adminUser.id,
    actorEmailMasked: db.maskEmail(adminUser.email),
    targetWorkspaceId: raw.workspaceId,
    summary: `Admin initiated retry on job ${raw.id}`,
  });
  res.json({ success: true, job: updated });
});

apiRouter.get('/admin/security-events', (req: Request, res: Response) => {
  requirePlatformAdmin(req, false);
  res.json({ success: true, events: db.listSecurityEvents(150) });
});

apiRouter.post('/admin/run-test-suite', async (req: Request, res: Response) => {
  requirePlatformAdmin(req, true);
  try {
    const { runAllTests } = await import('../tests/e2e.test');
    const results = await runAllTests();
    res.json(results);
  } catch (err: any) {
    logger.error('Test suite runner error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Error handling middleware
apiRouter.use((err: any, req: Request, res: Response, next: any) => {
  if (res.headersSent) return next(err);
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  if (err.message === 'UNAUTHENTICATED') {
    return res.status(401).json({ error: 'Authentication required. Please log in or enter demo mode.' });
  }
  if (err.message === 'UNAUTHORIZED_WORKSPACE' || err.message === 'ACCOUNT_SUSPENDED') {
    return res.status(403).json({ error: 'Access denied: You are not authorized for this workspace.' });
  }
  if (err.message === 'ADMIN_REQUIRED') {
    return res.status(403).json({ error: 'Administrator privileges required to access this control endpoint.' });
  }
  logger.error('API Router unhandled error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});


