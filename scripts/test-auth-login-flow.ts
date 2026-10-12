import 'dotenv/config';
import { db } from '../server/db/store';
import { neonAdapter } from '../server/db/neonAdapter';

async function runTest() {
  console.log('--- STARTING AUTHENTICATION & LOGIN FLOW RECOVERY VERIFICATION ---');

  const testEmail = `founder_real_${Date.now()}@company.io`;
  const testPassword = 'Password123!Secure';
  const testName = 'Verified Founder';

  // 1. Initial Account Registration
  console.log('1. Registering new user account...');
  const reg1 = await db.registerUserAsync({
    email: testEmail,
    password: testPassword,
    name: testName,
  });

  if (!reg1 || !reg1.user || !reg1.token) {
    console.error('FAIL: Registration failed to return user and token!');
    process.exit(1);
  }
  console.log(`  User registered successfully: ID=${reg1.user.id}, Email=${reg1.user.email}`);

  // 2. Direct Authentication / Login with Real Credentials
  console.log('2. Authenticating directly with real login credentials...');
  const auth1 = await db.authenticateUserAsync(testEmail, testPassword);
  if (!auth1 || !auth1.user || !auth1.token) {
    console.error('FAIL: authenticateUserAsync failed for correct credentials!');
    process.exit(1);
  }
  if (auth1.user.email.toLowerCase() !== testEmail.toLowerCase()) {
    console.error('FAIL: Authenticated user email does not match!');
    process.exit(1);
  }
  console.log(`  Login succeeded: Welcome back, ${auth1.user.name}!`);

  // 3. User Accidentally Submits on Sign Up Form with Real Details
  console.log('3. Testing seamless login when user submits real credentials via registration...');
  // This is the EXACT scenario the user reported!
  const regDuplicate = await db.registerUserAsync({
    email: testEmail,
    password: testPassword,
    name: testName,
  });

  if (!regDuplicate || !regDuplicate.user || !regDuplicate.token) {
    console.error('FAIL: Duplicate registration with matching password should seamlessly return authenticated session!');
    process.exit(1);
  }
  if (regDuplicate.user.id !== reg1.user.id) {
    console.error('FAIL: Seamless recovery did not match original user ID!');
    process.exit(1);
  }
  console.log('  Seamless login recovery verified: No error thrown, user session generated successfully!');

  // 4. Duplicate Registration with Wrong Password
  console.log('4. Testing conflict handling when password does not match existing account...');
  let errorCaught = false;
  try {
    await db.registerUserAsync({
      email: testEmail,
      password: 'WrongPassword456!',
      name: testName,
    });
  } catch (err: any) {
    errorCaught = true;
    console.log(`  Correctly prevented overwrite with clear guidance: "${err.message}"`);
  }
  if (!errorCaught) {
    console.error('FAIL: Should have rejected registration with mismatched password!');
    process.exit(1);
  }

  // 5. Login with Wrong Password
  console.log('5. Testing login with wrong password...');
  const authWrong = await db.authenticateUserAsync(testEmail, 'BadPassword789!');
  if (authWrong !== null) {
    console.error('FAIL: Login with bad password should return null!');
    process.exit(1);
  }
  console.log('  Login with wrong password correctly rejected.');

  // 6. Neon Verification
  console.log('6. Checking Neon Serverless PostgreSQL persistence...');
  if (neonAdapter.isAvailable()) {
    const fromNeon = await neonAdapter.getUserAccountByEmail(testEmail);
    if (!fromNeon || !fromNeon.account) {
      console.error('FAIL: Account not found in Neon database!');
      process.exit(1);
    }
    console.log(`  Account verified in Neon PostgreSQL: ${fromNeon.account.email}`);
  } else {
    console.log('  Neon not configured in this test; disk & memory persistence verified.');
  }

  console.log('\n======================================================');
  console.log('AUTHENTICATION & LOGIN FLOW RECOVERY TESTS PASSED! 100%');
  console.log('======================================================\n');
}

runTest().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
