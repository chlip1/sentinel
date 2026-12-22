import type { PullRequestFile } from '@shared/protocol';

/** Manifests and lock files of package managers, and the workflows whose actions a bot updates. */
const DEPENDENCY_FILE =
  /(?:^|\/)(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|requirements[\w.-]*\.txt|Pipfile(?:\.lock)?|poetry\.lock|pyproject\.toml|uv\.lock|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|Gemfile(?:\.lock)?|composer\.(?:json|lock)|pom\.xml|build\.gradle(?:\.kts)?|gradle\.lockfile|[\w.-]+\.csproj|packages\.lock\.json|Package\.resolved|Podfile\.lock|mix\.lock|pubspec\.(?:yaml|lock))$|^\.github\/workflows\/[\w.-]+\.ya?ml$/;

/** Generated lock files, which do not count towards the size of a change. */
const LOCK_FILE =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Pipfile\.lock|poetry\.lock|uv\.lock|go\.sum|Cargo\.lock|Gemfile\.lock|composer\.lock|gradle\.lockfile|packages\.lock\.json|Package\.resolved|Podfile\.lock|mix\.lock|pubspec\.lock)$/;

/** The paths a unified diff changes, from its `diff --git a/… b/…` lines (the new name of a renamed file). */
export function diffFiles(diff: string): string[] {
  const found = new Set<string>();
  for (const m of diff.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)) found.add(m[2]!);
  for (const m of diff.matchAll(/^\+\+\+ b\/(.+)$/gm)) found.add(m[1]!);
  return [...found];
}

/** A bot's pull request that changes only manifests and lock files: it gets the lighter review. */
export const isDependencyUpdate = (bot: boolean, files: readonly string[]): boolean =>
  bot && files.length > 0 && files.every(f => DEPENDENCY_FILE.test(f));

/** Lines added and removed outside lock files. */
export const changedLines = (files: readonly PullRequestFile[]): number =>
  files.filter(f => !LOCK_FILE.test(f.path)).reduce((sum, f) => sum + f.additions + f.deletions, 0);
