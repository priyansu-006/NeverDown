// Octokit helper for GitHub API integration
// Place this file in web/src/lib/github.ts

import { Octokit } from "@octokit/rest";

// Create an Octokit instance. The GitHub token is read from environment variable.
const octokit = new Octokit({
  auth: process.env.NEXT_PUBLIC_GITHUB_TOKEN,
});

/**
 * Parse a repository URL or "owner/repo" string and return owner and repo.
 * Throws an error if parsing fails.
 */
export function parseRepoIdentifier(input: string): { owner: string; repo: string } {
  // Trim whitespace
  const trimmed = input.trim();
  // If full URL, extract after github.com/
  const urlMatch = trimmed.match(/github\.com[/:]([^/]+)\/([^/?#]+)(?:\.git)?(?:\/.*)?$/i);
  if (urlMatch) {
    return {
      owner: urlMatch[1],
      repo: urlMatch[2].replace(/\.git$/i, ""),
    };
  }
  // Fallback to owner/repo format
  const parts = trimmed.split("/");
  if (parts.length === 2 && parts[0] && parts[1]) {
    return {
      owner: parts[0],
      repo: parts[1].replace(/\.git$/i, ""),
    };
  }
  throw new Error(`Could not parse GitHub repository identifier: ${input}`);
}

/**
 * Fetch repository information using Octokit.
 * Returns the repository data as returned by GitHub API.
 */
export async function fetchRepoInfo(input: string) {
  const { owner, repo } = parseRepoIdentifier(input);
  const response = await octokit.repos.get({ owner, repo });
  return response.data;
}

/**
 * Verify that the repository exists and the user has access.
 * Returns true if reachable, otherwise throws an error.
 */
export async function verifyRepoAccess(input: string) {
  try {
    await fetchRepoInfo(input);
    return true;
  } catch (err) {
    throw new Error(`Unable to access repository ${input}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
