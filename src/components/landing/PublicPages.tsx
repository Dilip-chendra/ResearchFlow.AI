import React, { useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Database,
  Lock,
  CheckCircle2,
  BookOpen,
  HelpCircle,
  Mail,
  AlertCircle,
  Compass,
  XCircle,
} from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo';
import { DEFAULT_PUBLIC_PLANS, formatINR } from '../../../shared/publicPlans';

export type PublicPageRoute =
  | 'landing'
  | 'auth'
  | 'pricing'
  | 'features'
  | 'about'
  | 'contact'
  | 'docs'
  | 'help'
  | 'privacy'
  | 'terms'
  | 'security'
  | 'checkout-success'
  | 'checkout-failed'
  | 'not-found';

interface PublicSubPageProps {
  route: Exclude<PublicPageRoute, 'landing' | 'auth'>;
  onNavigate: (route: PublicPageRoute) => void;
  onSignIn: () => void;
  onGetStarted: () => void;
}

export const PublicSubPage: React.FC<PublicSubPageProps> = ({
  route,
  onNavigate,
  onSignIn,
  onGetStarted,
}) => {
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);

  return (
    <div className="rf-editorial min-h-screen flex flex-col">
      {/* Shared Public Editorial Subpage Header */}
      <header className="sticky top-0 z-30 bg-[#F6F4EF]/95 backdrop-blur-sm border-b border-[#DDD9CE]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-4 sm:gap-6 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="cursor-pointer focus:outline-none shrink-0 flex items-center min-h-[44px]"
              aria-label="Return to ResearchFlow AI Home"
            >
              <span className="sm:hidden">
                <BrandLogo size="xs" variant="editorial" showBadge={false} />
              </span>
              <span className="hidden sm:inline-flex">
                <BrandLogo size="sm" variant="editorial" />
              </span>
            </button>
            <nav className="hidden md:flex items-center gap-5 text-[13px] font-medium text-[#57564F]" aria-label="Public resources">
              {[
                { id: 'features', label: 'Capabilities' },
                { id: 'pricing', label: 'Pricing' },
                { id: 'security', label: 'Security' },
                { id: 'docs', label: 'Documentation' },
                { id: 'about', label: 'About' },
              ].map((nav) => (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => onNavigate(nav.id as PublicPageRoute)}
                  className={`cursor-pointer transition-colors py-1 ${
                    route === nav.id ? 'text-[#0B5D4B] font-semibold' : 'hover:text-[#111210]'
                  }`}
                >
                  {nav.label}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[40px] px-3 rounded-md text-xs font-semibold text-[#111210] hover:bg-[#EDEAE1] cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="min-h-[40px] px-4 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold cursor-pointer"
            >
              <span className="sm:hidden">Start</span>
              <span className="hidden sm:inline">Start researching</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57564F] hover:text-[#111210] cursor-pointer min-h-[36px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to overview</span>
        </button>

        {route === 'features' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">
                Capabilities grounded in source evidence
              </h1>
              <p className="text-base text-[#57564F] prose-measure leading-relaxed">
                ResearchFlow AI connects public web retrieval, verbatim claim tracking, contradiction checks, temporal market memory, campaign strategy briefs, and execution tasks inside isolated customer workspaces.
              </p>
            </div>
            <div className="divide-y divide-[#DDD9CE] border-y border-[#DDD9CE]">
              {[
                {
                  title: 'Company & Competitor Intelligence',
                  desc: 'Tracks your confirmed company details separately from retrieved competitor evidence and footprint checks—zero placeholder completeness inflation.',
                },
                {
                  title: 'Structured Market Research Runs',
                  desc: 'Validates public URLs, removes navigation boilerplate, extracts verbatim quotations anchored to sources, and checkpoints progress cleanly.',
                },
                {
                  title: 'Contradiction & Conflict Visibility',
                  desc: 'Preserves opposing pricing or product claims side-by-side instead of silently blending conflicting sources into a guess.',
                },
                {
                  title: 'Campaigns Linked to Evidence',
                  desc: 'Generates LinkedIn, email, and comparison SEO drafts referencing supporting findings rather than generic marketing clichés.',
                },
                {
                  title: 'Action Tasks & Outcome Memory',
                  desc: 'Converts strategic decisions into Kanban execution tasks and records what actually worked back into workspace history.',
                },
                {
                  title: 'Flexible AI Provider Routing',
                  desc: 'Run on Managed AI workspace quotas or configure your own encrypted API keys across supported providers.',
                },
              ].map((item) => (
                <div key={item.title} className="py-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-8">
                  <h2 className="md:col-span-4 text-base font-bold text-[#111210]">{item.title}</h2>
                  <p className="md:col-span-8 text-sm text-[#57564F] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'pricing' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">
                Authoritative Workspace Plans
              </h1>
              <p className="text-base text-[#57564F] prose-measure">
                Mirrors our live INR billing catalog—start free inside an isolated workspace or pick Managed AI vs. Bring Your Own Key (BYOK) direct billing.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {DEFAULT_PUBLIC_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`bg-white rounded-lg p-6 flex flex-col justify-between border ${
                    plan.highlighted ? 'border-[#0B5D4B] ring-1 ring-[#0B5D4B]/20' : 'border-[#DDD9CE]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="space-y-1">
                      {plan.badge && (
                        <span className="inline-block font-mono text-[10px] px-2 py-0.5 rounded bg-[#F6F4EF] text-[#57564F] uppercase font-semibold">
                          {plan.badge}
                        </span>
                      )}
                      <h2 className="text-base font-bold text-[#111210]">{plan.name}</h2>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-extrabold text-[#111210] tabular-nums">
                        {formatINR(plan.monthlyPriceINR)}
                      </span>
                      <span className="text-xs text-[#57564F]">
                        /month {plan.yearlyPriceINR > 0 ? `(${formatINR(plan.yearlyPriceINR)}/yr)` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-[#57564F]">{plan.description}</p>
                    <ul className="space-y-2 text-xs text-[#111210] pt-2 border-t border-[#DDD9CE]">
                      {plan.features.map((pt) => (
                        <li key={pt} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0B5D4B] shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={onGetStarted}
                    className={`mt-6 w-full min-h-[44px] rounded-md text-xs font-semibold cursor-pointer ${
                      plan.highlighted
                        ? 'bg-[#0B5D4B] hover:bg-[#084739] text-white'
                        : 'bg-[#F6F4EF] hover:bg-[#EDEAE1] text-[#111210] border border-[#DDD9CE]'
                    }`}
                  >
                    Start researching
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'security' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#0B5D4B]">
                <Lock className="w-3.5 h-3.5" />
                Implemented Isolation Controls
              </div>
              <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">
                Security &amp; Tenant Isolation
              </h1>
              <p className="text-base text-[#57564F] prose-measure leading-relaxed">
                Workspaces are engineered with server-enforced session verification and strict customer data boundaries. We describe only controls implemented in the application—no claimed unverified compliance certifications.
              </p>
            </div>
            <div className="space-y-4">
              {[
                {
                  icon: ShieldCheck,
                  title: 'Fail-Closed Multi-Tenant Isolation',
                  body: 'Every authenticated request checks session authenticity and user-to-workspace membership on the server, scoping queries strictly to the active workspace.',
                },
                {
                  icon: Database,
                  title: 'Verified Identity & Encrypted BYOK Vault',
                  body: 'Customer-supplied API keys are encrypted server-side and never shipped to browser bundles or logged in console diagnostics.',
                },
                {
                  icon: Compass,
                  title: 'Outbound Request & Sandbox Safeguards',
                  body: 'Automated web retrieval blocks private/internal IP addresses and validates redirect targets before fetching. Interactive public demos stay isolated in temporary visitor sandboxes.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="bg-white border border-[#DDD9CE] rounded-lg p-5 flex items-start gap-3.5">
                    <Icon className="w-5 h-5 text-[#0B5D4B] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-[#111210]">{card.title}</h2>
                      <p className="text-sm text-[#57564F] leading-relaxed">{card.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {route === 'about' && (
          <div className="space-y-5 prose-measure">
            <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">About ResearchFlow AI</h1>
            <p className="text-base text-[#57564F] leading-relaxed">
              Most market research breaks in one of two ways: persuasive summaries with zero verifiable citations, or static competitive decks that go stale before decisions ship.
            </p>
            <p className="text-base text-[#57564F] leading-relaxed">
              ResearchFlow AI is built so every strategic insight links directly back to the retrieved source, preserves contradicting claims transparently, and connects decisions straight into team campaigns, tasks, and long-term workspace memory.
            </p>
          </div>
        )}

        {route === 'docs' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#0B5D4B]">
              <BookOpen className="w-5 h-5" />
              <span className="font-mono text-xs uppercase tracking-wider">Workspace Guide</span>
            </div>
            <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">Platform Documentation</h1>
            <div className="space-y-4">
              {[
                {
                  step: '1. Configure Company Context',
                  text: 'Add your official brand name, URL, description, and customer focus in Company Intelligence. Missing fields stay marked uninitialized instead of auto-filled.',
                },
                {
                  step: '2. Run Competitor Research',
                  text: 'Provide target competitor pages. ResearchFlow retrieves public text cleanly, extracts attributed claims, and preserves contradicting observations side-by-side.',
                },
                {
                  step: '3. Verify Claims Before Publishing',
                  text: 'Distinguish capture integrity (whether retrieved page text drifted) from factual verification across multiple sources or manual team review inside the Evidence Library.',
                },
                {
                  step: '4. Execute & Record Outcomes',
                  text: 'Promote high-impact War Room opportunities into Campaign Briefs and Kanban Action Tasks, then log observed results to inform future strategy.',
                },
              ].map((d) => (
                <div key={d.step} className="bg-white border border-[#DDD9CE] rounded-lg p-5 space-y-1.5">
                  <h2 className="text-base font-bold text-[#111210]">{d.step}</h2>
                  <p className="text-sm text-[#57564F] leading-relaxed">{d.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'help' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#0B5D4B]">
              <HelpCircle className="w-5 h-5" />
              <span className="font-mono text-xs uppercase tracking-wider">Support Reference</span>
            </div>
            <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">Help Center</h1>
            <div className="space-y-4">
              {[
                {
                  q: 'Why does a research run finish as "Partially Completed"?',
                  a: 'When external AI providers hit temporary rate limits, ResearchFlow preserves already captured sources and verified claims cleanly rather than freezing or discarding progress.',
                },
                {
                  q: 'Why does Company Intelligence show 0% on a brand-new account?',
                  a: 'Readiness counts only business details you confirm directly. Connect your official URL or complete setup to populate your workspace baseline.',
                },
                {
                  q: 'How do Managed AI and BYOK plans differ?',
                  a: 'Managed AI includes hosted token quotas in your monthly plan; BYOK lets you plug in your own encrypted provider keys directly from Settings.',
                },
              ].map((item) => (
                <div key={item.q} className="bg-white border border-[#DDD9CE] rounded-lg p-5 space-y-1.5">
                  <h2 className="text-sm font-bold text-[#111210]">{item.q}</h2>
                  <p className="text-sm text-[#57564F] leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'contact' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#0B5D4B]">
              <Mail className="w-5 h-5" />
              <span className="font-mono text-xs uppercase tracking-wider">Direct Inquiry</span>
            </div>
            <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">Contact &amp; Support</h1>
            <p className="text-sm text-[#57564F]">
              Reach founder &amp; engineering support directly at{' '}
              <a href="mailto:dilip.madagari@gmail.com" className="text-[#0B5D4B] font-semibold underline underline-offset-2">
                dilip.madagari@gmail.com
              </a>
              .
            </p>
            <div className="bg-white border border-[#DDD9CE] rounded-lg p-6 space-y-4">
              {contactSubmitted ? (
                <div className="p-4 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-sm text-[#065F46]">
                  Inquiry prepared.{' '}
                  <a
                    href={`mailto:dilip.madagari@gmail.com?subject=${encodeURIComponent('ResearchFlow AI Inquiry')}&body=${encodeURIComponent(`From: ${contactEmail}\n\n${contactMessage}`)}`}
                    className="font-semibold underline"
                  >
                    Open in email client
                  </a>{' '}
                  to send directly.
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!contactEmail.trim() || !contactMessage.trim()) return;
                    setContactSubmitted(true);
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label htmlFor="contact-email" className="block text-xs font-semibold text-[#111210] mb-1">
                      Work Email
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full h-11 px-3 rounded-md border border-[#DDD9CE] text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-message" className="block text-xs font-semibold text-[#111210] mb-1">
                      How can we help?
                    </label>
                    <textarea
                      id="contact-message"
                      required
                      rows={4}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="Describe your research workflow, workspace request, or question..."
                      className="w-full p-3 rounded-md border border-[#DDD9CE] text-sm bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold cursor-pointer"
                  >
                    Prepare support email
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {route === 'privacy' && (
          <div className="space-y-5 prose-measure">
            <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">Privacy Policy</h1>
            <p className="text-sm text-[#57564F] leading-relaxed">
              Workspace records, source captures, extracted evidence, strategic decisions, watchlists, and optional BYOK credentials remain isolated per tenant workspace and are not shared across customer accounts or used to train external foundation models.
            </p>
            <p className="text-sm text-[#57564F] leading-relaxed">
              Account passwords are salted and hashed server-side, sessions expire cleanly upon revocation or logout, and administrative views mask customer email addresses while restricting access to private workspace content. Only minimal, non-PII product reliability counters (research completion, export counts, feedback ratings) are collected to improve the beta.
            </p>
            <p className="text-sm text-[#57564F] leading-relaxed">
              <strong>Data Retention &amp; Self-Service Deletion:</strong> Workspace owners may permanently delete their personal account, revoke active sessions, and purge owned personal workspaces at any time inside <em>Settings &amp; Billing → Profile &amp; Avatar → Delete Account</em>, or contact{' '}
              <a href="mailto:dilip.madagari@gmail.com" className="text-[#0B5D4B] underline font-semibold">
                dilip.madagari@gmail.com
              </a>
              .
            </p>
          </div>
        )}

        {route === 'terms' && (
          <div className="space-y-5 prose-measure">
            <h1 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210]">Terms of Service &amp; Closed Beta Notice</h1>
            <p className="text-sm text-[#57564F] leading-relaxed">
              Users are responsible for reviewing external research sources, respecting target website access policies and applicable laws, and confirming factual accuracy prior to publishing external claims or commercial commitments.
            </p>
            <p className="text-sm text-[#57564F] leading-relaxed">
              ResearchFlow AI supplies automated retrieval, evidence traceability, and workflow organization tooling without guaranteeing continuous third-party API or foundation model availability. AI-generated summaries are analytical interpretations anchored to collected sources and should be independently reviewed.
            </p>
            <div className="bg-white border border-[#DDD9CE] rounded-lg p-5 space-y-2 text-xs text-[#57564F]">
              <div className="font-bold text-[#111210] uppercase tracking-wider font-mono text-[11px]">
                Closed Beta Free-Tier Infrastructure Notice
              </div>
              <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
                <li><strong>Cold Starts:</strong> Hosted on zero-cost beta infrastructure; inactive API instances may pause after ~15 minutes and require up to ~50 seconds to wake on the first request.</li>
                <li><strong>Monitoring Cadence:</strong> Watchlist and competitor change checks run on demand and via bounded free schedules rather than continuous enterprise streaming.</li>
                <li><strong>Source Coverage &amp; Quotas:</strong> Free Community workspaces operate with monthly run, crawl, and storage bounds ($0.00 paid API policy); optional government/patent datasets require operator credentials.</li>
                <li><strong>Commercial Billing:</strong> Live checkout is disabled during Closed Beta ($0.00 tier active). Support is available via{' '}
                  <a href="mailto:dilip.madagari@gmail.com" className="text-[#0B5D4B] underline">dilip.madagari@gmail.com</a>.
                </li>
              </ul>
            </div>
          </div>
        )}

        {route === 'checkout-success' && (
          <div className="bg-white border border-[#0B5D4B]/40 rounded-lg p-8 text-center space-y-4 max-w-lg mx-auto">
            <CheckCircle2 className="w-10 h-10 text-[#0B5D4B] mx-auto" />
            <h1 className="ed-display text-3xl font-normal text-[#111210]">Subscription confirmation</h1>
            <p className="text-sm text-[#57564F] leading-relaxed">
              Sign in to your workspace to view your active plan entitlements and updated usage limits in Settings &amp; Billing.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                className="min-h-[44px] px-5 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold cursor-pointer"
              >
                Open Workspace
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="min-h-[44px] px-4 rounded-md border border-[#DDD9CE] text-sm font-semibold text-[#111210] hover:bg-[#EDEAE1] cursor-pointer"
              >
                Review Plans
              </button>
            </div>
          </div>
        )}

        {route === 'checkout-failed' && (
          <div className="bg-white border border-[#B45309]/40 rounded-lg p-8 text-center space-y-4 max-w-lg mx-auto">
            <XCircle className="w-10 h-10 text-[#B45309] mx-auto" />
            <h1 className="ed-display text-3xl font-normal text-[#111210]">Checkout cancelled or incomplete</h1>
            <p className="text-sm text-[#57564F] leading-relaxed">
              No plan changes were applied. You can continue on the Free Community tier or select another plan anytime inside Billing.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="min-h-[44px] px-5 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold cursor-pointer"
              >
                Return to Pricing
              </button>
              <button
                type="button"
                onClick={() => onNavigate('landing')}
                className="min-h-[44px] px-4 rounded-md border border-[#DDD9CE] text-sm font-semibold text-[#111210] hover:bg-[#EDEAE1] cursor-pointer"
              >
                Go Home
              </button>
            </div>
          </div>
        )}

        {route === 'not-found' && (
          <div className="bg-white border border-[#DDD9CE] rounded-lg p-8 text-center space-y-4 max-w-lg mx-auto">
            <AlertCircle className="w-10 h-10 text-[#B45309] mx-auto" />
            <h1 className="ed-display text-3xl font-normal text-[#111210]">Page not found</h1>
            <p className="text-sm text-[#57564F]">
              The route you requested does not exist. Return to the main ResearchFlow AI overview or sign in to your workspace.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('landing')}
                className="min-h-[44px] px-5 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold cursor-pointer"
              >
                Go Home
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="min-h-[44px] px-4 rounded-md border border-[#DDD9CE] text-sm font-semibold text-[#111210] hover:bg-[#EDEAE1] cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-[#DDD9CE] bg-[#F6F4EF] py-6 px-4 sm:px-6 text-xs text-[#57564F]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>&copy; {new Date().getFullYear()} ResearchFlow AI — Evidence Intelligence Workspace</span>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => onNavigate('security')} className="hover:text-[#111210] cursor-pointer">Security</button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-[#111210] cursor-pointer">Privacy</button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-[#111210] cursor-pointer">Terms</button>
            <button type="button" onClick={() => onNavigate('help')} className="hover:text-[#111210] cursor-pointer">Help</button>
            <button type="button" onClick={() => onNavigate('contact')} className="hover:text-[#111210] cursor-pointer">Contact</button>
          </div>
        </div>
      </footer>
    </div>
  );
};
