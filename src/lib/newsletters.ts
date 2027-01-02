import { getCollection, type CollectionEntry } from 'astro:content';

export type Issue = CollectionEntry<'newsletters'>;

/** Published issues, newest first. Drafts never appear on the site. */
export async function getIssues(): Promise<Issue[]> {
  const issues = await getCollection('newsletters', ({ data }) => !data.draft);
  return issues.sort((a, b) => b.data.issue - a.data.issue);
}

export const issuePath = (issue: Issue) => `/newsletter/archive/${issue.id}/`;

/** "Issue 007": the short label used on cards, covers and in the email subject. */
export const issueLabel = (issue: Issue) => `Issue ${String(issue.data.issue).padStart(3, '0')}`;
