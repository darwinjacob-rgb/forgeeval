// ====================================================
// ForgeEval — Phase 1B Automated Verification Suite
// Comprehensive tests for GitHub submission, safe ingestion,
// repository metadata, error handling, RBAC, and IDOR protection.
// ====================================================

const BASE_URL = 'http://localhost:5000/api/v1';

async function request(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, data: json, cookie: setCookie };
}

function extractToken(setCookieHeader) {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(/token=([^;]+)/);
  return match ? match[1] : null;
}

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  console.log('====================================================');
  console.log('STARTING PHASE 1B COMPREHENSIVE VERIFICATION');
  console.log('====================================================\n');

  // 1. Participant A Login / Register
  console.log('[1] Participant A Authentication:');
  const userAEmail = `participant_a_${Date.now()}@example.com`;
  const regARes = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Alice Developer',
      email: userAEmail,
      password: 'Password123!',
      role: 'PARTICIPANT',
    }),
  });
  assert(regARes.status === 201, 'Participant A registered');
  const tokenA = extractToken(regARes.cookie);
  const cookieHeaderA = `token=${tokenA}`;

  // 2. Participant B Login / Register
  console.log('\n[2] Participant B Authentication:');
  const userBEmail = `participant_b_${Date.now()}@example.com`;
  const regBRes = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Bob Competitor',
      email: userBEmail,
      password: 'Password123!',
      role: 'PARTICIPANT',
    }),
  });
  assert(regBRes.status === 201, 'Participant B registered');
  const tokenB = extractToken(regBRes.cookie);
  const cookieHeaderB = `token=${tokenB}`;

  // 3. Admin Authentication
  console.log('\n[3] Admin Authentication:');
  const adminEmail = `admin_${Date.now()}@example.com`;
  const regAdminRes = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'ForgeEval Administrator',
      email: adminEmail,
      password: 'Password123!',
      role: 'ADMIN',
    }),
  });
  assert(regAdminRes.status === 201, 'Admin registered');
  const tokenAdmin = extractToken(regAdminRes.cookie);
  const cookieHeaderAdmin = `token=${tokenAdmin}`;

  // 4. Setup Hackathon, Problem & Teams
  console.log('\n[4] Hackathon & Problem Setup:');
  const probRes = await request('/problems', {
    headers: { Cookie: cookieHeaderAdmin },
  });
  assert(probRes.status === 200, 'Fetched problems list');
  let problem = probRes.data?.data?.problems?.[0];

  if (!problem) {
    const createProb = await request('/problems', {
      method: 'POST',
      headers: { Cookie: cookieHeaderAdmin },
      body: JSON.stringify({
        title: 'Real-Time Edge Fraud Detector',
        description: 'Design a distributed edge fraud detection pipeline processing 50k transactions/sec with ML scoring.',
        category: 'FinTech',
        difficulty: 'HARD',
      }),
    });
    problem = createProb.data?.data?.problem;
  }
  assert(Boolean(problem?.id), `Target problem selected: ${problem?.id} (${problem?.title})`);

  // Create team for Participant A
  const hackathonsRes = await request('/hackathons');
  let hackathon = hackathonsRes.data?.data?.hackathons?.[0];
  if (!hackathon) {
    const createHack = await request('/hackathons', {
      method: 'POST',
      headers: { Cookie: cookieHeaderAdmin },
      body: JSON.stringify({
        name: 'ForgeEval Alpha 2026',
        startDate: new Date().toISOString(),
        endDate: new Date(Date.now() + 86400000 * 5).toISOString(),
        status: 'ACTIVE',
      }),
    });
    hackathon = createHack.data?.data?.hackathon;
  }
  assert(Boolean(hackathon?.id), `Active hackathon available: ${hackathon?.id}`);

  const teamARes = await request('/teams', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      name: `CyberShield Team A ${Date.now().toString().slice(-4)}`,
      hackathonId: hackathon.id,
    }),
  });
  const teamA = teamARes.data?.data?.team;
  assert(Boolean(teamA?.id), `Team A created: ${teamA?.id}`);

  // Create team for Participant B
  const teamBRes = await request('/teams', {
    method: 'POST',
    headers: { Cookie: cookieHeaderB },
    body: JSON.stringify({
      name: `Falcon Team B ${Date.now().toString().slice(-4)}`,
      hackathonId: hackathon.id,
    }),
  });
  const teamB = teamBRes.data?.data?.team;
  assert(Boolean(teamB?.id), `Team B created: ${teamB?.id}`);

  // 5. Test GitHub URL Validation
  console.log('\n[5] GitHub URL Validation Tests (Rejecting invalid URLs):');

  // Test 5.1: completely invalid string
  const badUrl1 = await request('/participant/submissions', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      problemId: problem.id,
      teamId: teamA.id,
      projectName: 'Test Project',
      repositoryUrl: 'not-even-a-url',
    }),
  });
  assert(badUrl1.status === 400, 'Rejected non-URL string as GitHub repo');

  // Test 5.2: non-GitHub host (e.g. gitlab or malicious site)
  const badUrl2 = await request('/participant/submissions', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      problemId: problem.id,
      teamId: teamA.id,
      projectName: 'Test Project',
      repositoryUrl: 'https://gitlab.com/team/project',
    }),
  });
  assert(badUrl2.status === 400, 'Rejected non-GitHub host (gitlab.com)');

  // Test 5.3: missing repo path
  const badUrl3 = await request('/participant/submissions', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      problemId: problem.id,
      teamId: teamA.id,
      projectName: 'Test Project',
      repositoryUrl: 'https://github.com/justanowner',
    }),
  });
  assert(badUrl3.status === 400, 'Rejected incomplete GitHub URL (no repo)');

  // Test 5.4: path traversal attempt
  const badUrl4 = await request('/participant/submissions', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      problemId: problem.id,
      teamId: teamA.id,
      projectName: 'Test Project',
      repositoryUrl: 'https://github.com/../../etc/passwd',
    }),
  });
  assert(badUrl4.status === 400, 'Rejected path traversal sequence in GitHub URL');

  // 6. Test Valid Submission Creation & Immediate Non-Blocking Response
  console.log('\n[6] Valid Submission Creation (Public GitHub Repository):');
  const validProblemRes = await request('/problems', {
    method: 'POST',
    headers: { Cookie: cookieHeaderAdmin },
    body: JSON.stringify({
      title: `Distributed Engine Track ${Date.now()}`,
      description: 'High-throughput anomaly detection specification.',
      category: 'FinTech',
      difficulty: 'HARD',
    }),
  });
  const validProblem = validProblemRes.data?.data?.problem || problem;

  const validGithubUrl = 'https://github.com/octocat/Hello-World';
  const subStart = Date.now();
  const subRes = await request('/participant/submissions', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      problemId: validProblem.id,
      teamId: teamA.id,
      projectName: 'Distributed Fraud Prevention Core',
      projectDescription: 'High-throughput edge anomaly detector and scoring engine.',
      repositoryUrl: validGithubUrl,
      branch: 'master',
      demoUrl: 'https://demo.fraudcore.io',
      docUrl: 'https://docs.fraudcore.io',
    }),
  });
  const subLatency = Date.now() - subStart;

  assert(subRes.status === 201, 'Submission successfully created (201 Created)');
  assert(subLatency < 3000, `Request returned immediately without blocking (${subLatency}ms)`);
  const submissionA = subRes.data?.data?.submission;
  assert(Boolean(submissionA?.id), `Submission ID returned: ${submissionA?.id}`);
  assert(submissionA?.status === 'SUBMITTED', 'Participant sees status: SUBMITTED');
  assert(submissionA?.ingestionStatus === 'PENDING', 'Initial ingestionStatus is PENDING');
  assert(submissionA?.repositoryUrl === 'https://github.com/octocat/Hello-World', 'Normalized repository URL returned');

  // 7. Test Asynchronous Automatic Ingestion
  console.log('\n[7] Asynchronous Ingestion & Repository Status Polling:');
  let finalStatus = submissionA.ingestionStatus;
  let pollAttempts = 0;
  let statusDetail = null;

  while (pollAttempts < 20 && finalStatus !== 'READY' && finalStatus !== 'FAILED') {
    await sleep(2000);
    pollAttempts++;
    const statusRes = await request(`/participant/submissions/${submissionA.id}/repository-status`, {
      headers: { Cookie: cookieHeaderA },
    });
    if (statusRes.status === 200) {
      statusDetail = statusRes.data?.data;
      finalStatus = statusDetail.ingestionStatus;
      console.log(`  ... poll ${pollAttempts}: ingestionStatus = ${finalStatus}`);
    }
  }

  assert(finalStatus === 'READY', `Repository ingestion successfully completed: status = ${finalStatus}`);

  // 8. Test Repository Metadata Stored
  console.log('\n[8] Verify Stored Repository Metadata:');
  const detailRes = await request(`/participant/submissions/${submissionA.id}`, {
    headers: { Cookie: cookieHeaderA },
  });
  assert(detailRes.status === 200, 'Fetched participant submission detail');
  const fullSub = detailRes.data?.data?.submission;

  assert(fullSub?.ingestionStatus === 'READY', 'Detail view reports ingestionStatus: READY');
  assert(fullSub?.githubUrl === 'https://github.com/octocat/Hello-World', 'githubUrl correctly persisted');
  assert(fullSub?.repoOwner === 'octocat', `repoOwner persisted: ${fullSub?.repoOwner}`);
  assert(fullSub?.repoName === 'Hello-World', `repoName persisted: ${fullSub?.repoName}`);
  assert(Boolean(fullSub?.ingestedAt), `ingestedAt timestamp persisted: ${fullSub?.ingestedAt}`);
  assert(Boolean(fullSub?.repoMetadata), 'repoMetadata JSON stored in database');
  assert(fullSub?.repoMetadata?.fileCount > 0, `fileCount recorded: ${fullSub?.repoMetadata?.fileCount}`);
  assert(fullSub?.repoMetadata?.hasReadme === true, 'README presence detected and recorded');

  // Verify timeline reflects READY
  const repoStep = fullSub?.timeline?.find((s) => s.step === 'REPOSITORY_INGESTION');
  assert(repoStep?.status === 'COMPLETED', 'Timeline reflects Repository Ingestion COMPLETED');

  // 9. Test Invalid/Nonexistent Repository Handling
  console.log('\n[9] Nonexistent / Inaccessible Repository Handling:');
  // Need another problem or team for another submission
  const createProb2 = await request('/problems', {
    method: 'POST',
    headers: { Cookie: cookieHeaderAdmin },
    body: JSON.stringify({
      title: 'Decentralized Identity Vault',
      description: 'Zero-knowledge proof credential storage and verification system.',
      category: 'Web3 Infrastructure',
      difficulty: 'MEDIUM',
    }),
  });
  const problem2 = createProb2.data?.data?.problem;

  const invalidRepoRes = await request('/participant/submissions', {
    method: 'POST',
    headers: { Cookie: cookieHeaderA },
    body: JSON.stringify({
      problemId: problem2.id,
      teamId: teamA.id,
      projectName: 'Failed Repo Test',
      repositoryUrl: 'https://github.com/octocat/this-repo-absolutely-does-not-exist-xyz123',
    }),
  });
  assert(invalidRepoRes.status === 201, 'Submission received and queued for ingestion');
  const failedSubId = invalidRepoRes.data?.data?.submission?.id;

  let failedStatus = 'PENDING';
  let failPollAttempts = 0;
  let failedDetail = null;

  while (failPollAttempts < 15 && failedStatus !== 'FAILED') {
    await sleep(2000);
    failPollAttempts++;
    const fRes = await request(`/participant/submissions/${failedSubId}/repository-status`, {
      headers: { Cookie: cookieHeaderA },
    });
    if (fRes.status === 200) {
      failedDetail = fRes.data?.data;
      failedStatus = failedDetail.ingestionStatus;
      console.log(`  ... poll ${failPollAttempts}: failed repo ingestionStatus = ${failedStatus}`);
    }
  }

  assert(failedStatus === 'FAILED', 'Inaccessible repository status transitioned to FAILED');
  assert(
    typeof failedDetail?.ingestionError === 'string' && failedDetail.ingestionError.length > 5,
    `Human-readable error recorded: "${failedDetail?.ingestionError}"`
  );
  assert(
    !failedDetail?.ingestionError.includes('Error:') && !failedDetail?.ingestionError.includes('at '),
    'No internal stack traces exposed to participant'
  );

  // 10. Test IDOR & Access Control
  console.log('\n[10] IDOR & Access Control Security Tests:');

  // Test 10.1: Participant A accessing own submission
  const aAccessOwn = await request(`/participant/submissions/${submissionA.id}`, {
    headers: { Cookie: cookieHeaderA },
  });
  assert(aAccessOwn.status === 200, 'Participant A can access own submission');

  // Test 10.2: Participant B accessing Participant A's submission via /participant/submissions/:id
  const bAccessA = await request(`/participant/submissions/${submissionA.id}`, {
    headers: { Cookie: cookieHeaderB },
  });
  assert(bAccessA.status === 403, 'Participant B blocked from accessing Participant A submission (403 Forbidden)');

  // Test 10.3: Participant B accessing Participant A's repository-status
  const bAccessStatusA = await request(`/participant/submissions/${submissionA.id}/repository-status`, {
    headers: { Cookie: cookieHeaderB },
  });
  assert(bAccessStatusA.status === 403, 'Participant B blocked from repository-status of Participant A (403 Forbidden)');

  // Test 10.4: Participant B accessing Participant A's submission via /submissions/:id
  const bAccessGeneralA = await request(`/submissions/${submissionA.id}`, {
    headers: { Cookie: cookieHeaderB },
  });
  assert(bAccessGeneralA.status === 403, 'Participant B blocked from general /submissions/:id endpoint (403 Forbidden)');

  // 11. Admin & Judge Portal Access Tests
  console.log('\n[11] Admin & Judge Portal Access Tests:');
  const adminViewA = await request(`/submissions/${submissionA.id}`, {
    headers: { Cookie: cookieHeaderAdmin },
  });
  assert(adminViewA.status === 200, 'Admin can view Participant submission');
  const adminSubData = adminViewA.data?.data?.submission;
  assert(adminSubData?.ingestionStatus === 'READY', 'Admin sees ingestionStatus READY');
  assert(adminSubData?.githubUrl === 'https://github.com/octocat/Hello-World', 'Admin sees GitHub URL');

  // Admin lists all submissions
  const adminList = await request('/submissions', {
    headers: { Cookie: cookieHeaderAdmin },
  });
  assert(adminList.status === 200, 'Admin can list all submissions');
  const foundInList = adminList.data?.data?.submissions?.some((s) => s.id === submissionA.id);
  assert(foundInList, 'Participant submission appears in Admin/Judge submission inventory');

  // 12. Regression: Existing V1 & V2 Features
  console.log('\n[12] Regression Testing (V1 & V2 Functionality):');
  const dashboardRes = await request('/participant/dashboard', {
    headers: { Cookie: cookieHeaderA },
  });
  assert(dashboardRes.status === 200, 'Participant dashboard endpoint functioning');

  const profileRes = await request('/participant/profile', {
    headers: { Cookie: cookieHeaderA },
  });
  assert(profileRes.status === 200, 'Participant profile endpoint functioning');

  const resultsRes = await request('/participant/results', {
    headers: { Cookie: cookieHeaderA },
  });
  assert(resultsRes.status === 200, 'Participant results endpoint functioning');

  console.log('\n====================================================');
  console.log(`RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
