import { getCollection, type CollectionEntry } from 'astro:content';
import { toneFor } from './posts';

export type Issue = CollectionEntry<'newsletters'>;

/** Issues live at /newsletter/<file-name>/, next to these pages, so an issue may not take one of their names. */
const RESERVED = new Set(['check-email', 'confirm', 'confirmed', 'unsubscribe', 'unsubscribed']);

/** Published issues, newest first. Drafts never appear on the site. */
export async function getIssues(): Promise<Issue[]> {
  const issues = await getCollection('newsletters', ({ data }) => !data.draft);
  for (const issue of issues) {
    if (RESERVED.has(issue.id)) throw new Error(`Newsletter issue "${issue.id}" clashes with a newsletter page of the same name. Rename the file.`);
  }
  return issues.sort((a, b) => b.data.issue - a.data.issue);
}

/** An issue's colour, as for posts, but never the orange of the masthead it sits beside. */
export const issueTone = (issue: Issue) => {
  const tone = toneFor(issue.id);
  return tone === 'tone-0' ? 'tone-4' : tone;
};

export const issuePath =(issue: Issue) => `/newsletter/${issue.id}/`;

/** "Issue 007": the short label used on cards, covers and in the email subject. */
export const issueLabel = (issue: Issue) => `Issue ${String(issue.data.issue).padStart(3, '0')}`;
