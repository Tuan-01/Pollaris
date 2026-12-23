import fs from 'fs';
import path from 'path';

const E2E_ROOT = path.resolve(__dirname, '..');
const MAP_FILE = path.join(E2E_ROOT, 'functional-coverage-map.json');
const RESULTS_FILE = path.join(E2E_ROOT, 'reports', 'e2e-results.json');
const OUTPUT_FILE = path.join(E2E_ROOT, 'reports', 'functional-coverage.json');

interface FeatureEntry {
  id: string;
  uc: string;
  name: string;
  scenarios: string[];
}

interface CoverageMap {
  version: string;
  thresholdPct: number;
  features: FeatureEntry[];
}

interface PlaywrightResultEntry {
  status: string;
}

interface PlaywrightTest {
  status: string;
  results?: PlaywrightResultEntry[];
}

interface PlaywrightSpec {
  title: string;
  ok: boolean;
  tests?: PlaywrightTest[];
}

interface PlaywrightSuite {
  title?: string;
  specs?: PlaywrightSpec[];
  suites?: PlaywrightSuite[];
}

interface PlaywrightJsonReport {
  suites?: PlaywrightSuite[];
}

function collectScenarioStatuses(
  suites: PlaywrightSuite[],
  acc: Map<string, { title: string; passed: boolean }>,
): void {
  for (const suite of suites) {
    for (const spec of suite.specs ?? []) {
      const match = spec.title.match(/\[(UC\d{2}-S\d{2})\]/);
      if (match) {
        const scenarioId = match[1];
        const passed =
          spec.ok === true &&
          (spec.tests ?? []).every((t) =>
            t.status === 'expected' ||
            (t.results ?? []).some((r) => r.status === 'passed'),
          );
        const existing = acc.get(scenarioId);
        acc.set(scenarioId, {
          title: spec.title,
          passed: existing ? existing.passed && passed : passed,
        });
      }
    }
    if (suite.suites && suite.suites.length > 0) {
      collectScenarioStatuses(suite.suites, acc);
    }
  }
}

function main(): void {
  if (!fs.existsSync(MAP_FILE)) {
    console.error(`Missing functional coverage map: ${MAP_FILE}`);
    process.exit(1);
  }
  if (!fs.existsSync(RESULTS_FILE)) {
    console.error(`Missing Playwright JSON results: ${RESULTS_FILE}. Run "npm run test:e2e" first.`);
    process.exit(1);
  }

  const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')) as CoverageMap;
  const rawResults = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8')) as PlaywrightJsonReport;

  const scenarioMap = new Map<string, { title: string; passed: boolean }>();
  collectScenarioStatuses(rawResults.suites ?? [], scenarioMap);

  const ucCounts = new Map<string, { total: number; passed: number }>();
  for (const [scenarioId, info] of scenarioMap.entries()) {
    const uc = scenarioId.slice(0, 4);
    const current = ucCounts.get(uc) ?? { total: 0, passed: 0 };
    current.total += 1;
    if (info.passed) current.passed += 1;
    ucCounts.set(uc, current);
  }

  const evaluatedFeatures = map.features.map((feature) => {
    const scenarioDetails = feature.scenarios.map((id) => {
      const rec = scenarioMap.get(id);
      return {
        id,
        executed: Boolean(rec),
        passed: Boolean(rec?.passed),
        title: rec?.title ?? null,
      };
    });
    const passedScenarios = scenarioDetails.filter((s) => s.passed).map((s) => s.id);
    return {
      ...feature,
      tested: passedScenarios.length > 0,
      passedScenarios,
      scenarioDetails,
    };
  });

  const totalFeatures = evaluatedFeatures.length;
  const testedFeatures = evaluatedFeatures.filter((f) => f.tested).length;
  const coveragePct =
    totalFeatures === 0 ? 0 : Math.round((testedFeatures / totalFeatures) * 10_000) / 100;

  const totalScenarios = scenarioMap.size;
  const passedScenarios = Array.from(scenarioMap.values()).filter((s) => s.passed).length;
  const failedScenarios = totalScenarios - passedScenarios;

  const meetsThreshold = coveragePct >= map.thresholdPct && failedScenarios === 0;

  const report = {
    generatedAt: new Date().toISOString(),
    thresholdPct: map.thresholdPct,
    status: meetsThreshold ? 'PASS' : 'FAIL',
    summary: {
      totalFeatures,
      testedFeatures,
      functionalCoveragePct: coveragePct,
      totalScenarios,
      passedScenarios,
      failedScenarios,
    },
    perUseCase: Array.from(ucCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([uc, stats]) => ({ uc, ...stats })),
    features: evaluatedFeatures,
  };

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(report, null, 2), 'utf8');

  console.log('====================================================================');
  console.log(' Pollaris Automated System Testing — Functional Coverage Report     ');
  console.log('====================================================================');
  console.log(`Scenarios Executed : ${passedScenarios} passed / ${totalScenarios} total (${failedScenarios} failed)`);
  console.log(`Features Tested    : ${testedFeatures} / ${totalFeatures}`);
  console.log(`Functional Coverage: ${coveragePct.toFixed(2)}% (Threshold: >= ${map.thresholdPct}%)`);
  console.log('\nPer Use Case Breakdown:');
  for (const row of report.perUseCase) {
    console.log(`  ${row.uc}: ${row.passed}/${row.total} passed`);
  }
  console.log(`\nReport saved: reports/functional-coverage.json`);
  console.log(`Result      : ${meetsThreshold ? 'PASS' : 'FAIL'}`);
  console.log('====================================================================');

  process.exit(meetsThreshold ? 0 : 1);
}

main();
