#!/usr/bin/env node
// Dependency gate for CI. Runs npm audit in every workspace and fails on any
// high/critical advisory that is not in audit-exceptions.json. Exception IDs,
// packages, owners and dates are recorded; no credentials are read or printed.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const exceptions = JSON.parse(readFileSync(path.join(here, 'audit-exceptions.json'), 'utf8')).exceptions ?? [];
const today = new Date().toISOString().slice(0, 10);

const scopes = [
  { name: 'root', cwd: root },
  { name: 'client', cwd: path.join(root, 'client') },
  { name: 'server', cwd: path.join(root, 'server') },
];

const failures = [];

function advisoryIds(vulnerability) {
  const via = Array.isArray(vulnerability.via) ? vulnerability.via : [];
  const objects = via.filter((entry) => entry !== null && typeof entry === 'object');
  if (objects.length > 0) {
    return objects
      .map((entry) => String(entry.url || entry.source || entry.title || ''))
      .filter((value) => value.length > 0);
  }
  return via.filter((entry) => typeof entry === 'string').length > 0
    ? via.filter((entry) => typeof entry === 'string')
    : [vulnerability.range || 'unknown'];
}

function acceptedPackages(report) {
  const accepted = new Set();
  const vulnerabilities = report.vulnerabilities ?? {};

  for (const [pkg, vulnerability] of Object.entries(vulnerabilities)) {
    const ids = advisoryIds(vulnerability);
    const hasAcceptedAdvisory = ids.some((id) =>
      exceptions.some((exception) => {
        if (exception.package !== pkg || exception.severity !== vulnerability.severity) return false;
        if (exception.expires && exception.expires < today) return false;
        return id.includes(exception.id);
      }),
    );
    if (hasAcceptedAdvisory) accepted.add(pkg);
  }

  // Propagate along npm's via/effects chain so a pinned transitive advisory
  // does not fail its direct parent packages as an "unclassified" finding.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [pkg, vulnerability] of Object.entries(vulnerabilities)) {
      if (accepted.has(pkg)) continue;
      const links = [...(vulnerability.via ?? []), ...(vulnerability.effects ?? [])]
        .filter((entry) => typeof entry === 'string');
      if (links.some((link) => accepted.has(link))) {
        accepted.add(pkg);
        changed = true;
      }
    }
  }

  return accepted;
}

for (const scope of scopes) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npm, ['audit', '--json', '--audit-level=high'], {
    cwd: scope.cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  if (result.error) {
    failures.push(`${scope.name}: npm audit failed to run (${result.error.message})`);
    continue;
  }

  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    failures.push(`${scope.name}: npm audit did not return parseable JSON`);
    continue;
  }

  if (report.error) {
    failures.push(`${scope.name}: npm audit error ${report.error.code || ''} ${report.error.summary || ''}`.trim());
    continue;
  }

  const counts = report.metadata?.vulnerabilities ?? {};
  const acceptedNames = acceptedPackages(report);
  console.log(`${scope.name}: high=${counts.high ?? 0} critical=${counts.critical ?? 0}`);

  for (const [pkg, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
    const severity = vulnerability.severity ?? '';
    if (severity !== 'high' && severity !== 'critical') continue;
    const ids = advisoryIds(vulnerability);
    if (acceptedNames.has(pkg)) {
      console.log(`  accepted exception: ${pkg} ${severity} ${ids.join(', ') || 'via accepted chain'}`);
      continue;
    }
    failures.push(`${scope.name}: ${pkg} ${severity} ${ids.join(', ') || 'unclassified advisory'}`);
  }
}

if (failures.length > 0) {
  console.error('Dependency gate failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('Dependency gate passed (documented exceptions only).');
