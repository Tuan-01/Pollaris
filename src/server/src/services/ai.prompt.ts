export function cleanText(value: string, max = 1000): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export type EvidenceComment = { id: string; content: string; optionId: string | null };
export function uniqueComments(comments: EvidenceComment[]): EvidenceComment[] {
  const seen = new Set<string>();
  return comments.filter(c => {
    const key = cleanText(c.content).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 100);
}

export function evidencePrompt(poll: { title: string; description: string | null; options: { id: string; text: string }[] }, comments: EvidenceComment[], tallies?: { optionId: string; voteCount: number }[]) {
  const data = { title: cleanText(poll.title), description: cleanText(poll.description ?? ''),
    options: poll.options.map(o => ({ id: o.id, text: cleanText(o.text) })), ...(tallies ? { verifiedTallies: tallies } : {}) };
  return '<poll_data>' + JSON.stringify(data) + '</poll_data>\n' +
    comments.map(c => '<user_comment id="' + c.id + '" optionId="' + (c.optionId ?? '') + '">' + cleanText(c.content) + '</user_comment>').join('\n');
}

export const summaryInstruction = 'Summarize qualitative comment evidence. If verifiedTallies are supplied, distinguish those recorded counts from qualitative interpretation. If absent, do not discuss vote totals. Return JSON {summary,prosCons:[{optionId,optionText,pros:[{text,commentIds:[]}],cons:[{text,commentIds:[]}]}],sentimentScore: number from -1 to 1 or null,missingInformation:[]}. Include each supplied option exactly once, cite actual comment IDs for each claim, use empty lists if evidence is absent.';
export const comparisonInstruction = 'Compare options using only comments and user criteria. Return JSON {rankings:[{optionId,optionText,score:0-100,rationale,evidenceCommentIds:[]}],missingInformation:[]}. Include each option exactly once. Explain missing evidence; scores are subjective AI estimates, not vote percentages.';
