import type { Request, Response } from 'express';
import { VotingService } from '../services/voting.service';
import type { CastVoteInput } from '../types/poll.schemas';

export const VoteController = {
  /** POST /api/polls/:id/vote */
  async cast(req: Request, res: Response) {
    const { optionId } = req.body as CastVoteInput;
    const result = await VotingService.castVote(req.params.id, req.user!.id, optionId);
    res.status(201).json({ data: result });
  },
};
