import type { CommentNode, CreateCommentPayload, ToggleUpvoteResult } from '@/types/comment';
import { apiClient, authHeaders } from './client';

/** Returns the top-level comments; pass the token when signed in so `upvotedByMe` is accurate. */
export async function getComments(
  pollId: string,
  token?: string | null,
): Promise<CommentNode[]> {
  const res = await apiClient.get<{ data: CommentNode[] }>(`/api/polls/${pollId}/comments`, {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function createComment(
  pollId: string,
  payload: CreateCommentPayload,
  token: string,
): Promise<CommentNode> {
  const res = await apiClient.post<{ data: CommentNode }>(
    `/api/polls/${pollId}/comments`,
    payload,
    { headers: authHeaders(token) },
  );
  return res.data.data;
}

export async function deleteComment(commentId: string, token: string): Promise<void> {
  await apiClient.delete(`/api/comments/${commentId}`, { headers: authHeaders(token) });
}

export async function toggleUpvote(
  commentId: string,
  token: string,
): Promise<ToggleUpvoteResult> {
  const res = await apiClient.post<{ data: ToggleUpvoteResult }>(
    `/api/comments/${commentId}/upvote`,
    undefined,
    { headers: authHeaders(token) },
  );
  return res.data.data;
}
