import { Request, Response } from 'express';
import * as profile from './profile.service';

export const getProfile = async (req: Request, res: Response) => {
  res.json(await profile.getDetails(req.user!.id));
};

export const saveProfile = async (req: Request, res: Response) => {
  res.json(await profile.saveDetails(req.user!.id, req.body));
};