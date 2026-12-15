import type { Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
} from '../types/auth.schemas';

export const AuthController = {
  /** POST /api/auth/register */
  async register(req: Request, res: Response) {
    const result = await AuthService.register(req.body as RegisterInput);
    res.status(201).json({ data: result });
  },

  /** POST /api/auth/login */
  async login(req: Request, res: Response) {
    const result = await AuthService.login(req.body as LoginInput);
    res.json({ data: result });
  },

  /** GET /api/auth/me */
  async getMe(req: Request, res: Response) {
    const user = await AuthService.getMe(req.user!.id);
    res.json({ data: user });
  },

  /** PATCH /api/auth/me */
  async updateProfile(req: Request, res: Response) {
    const user = await AuthService.updateProfile(req.user!.id, req.body as UpdateProfileInput);
    res.json({ data: user });
  },

  /** PUT /api/auth/password */
  async changePassword(req: Request, res: Response) {
    const { currentPassword, newPassword } = req.body as ChangePasswordInput;
    await AuthService.changePassword(req.user!.id, currentPassword, newPassword);
    res.status(204).send();
  },
};
