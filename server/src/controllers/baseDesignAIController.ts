import { Request, Response, NextFunction } from "express";
import { generateBaseDesignSuggestions, generateTemplateBaseDesign, BaseDesignAIPromptInput } from "../services/base-design-ai.service.js";
import { AppError } from "../middleware/errorHandler.js";

export const generateAIBaseDesignSuggestions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const input: BaseDesignAIPromptInput = {
      prompt: req.body.prompt,
      category: req.body.category,
      baseType: req.body.baseType,
      canvasWidth: req.body.canvasWidth,
      canvasHeight: req.body.canvasHeight,
      closureConfigs: req.body.closureConfigs,
      metalFinishes: req.body.metalFinishes,
    };

    if (!input.prompt || input.prompt.trim().length === 0) {
      throw new AppError("Prompt is required", 400);
    }

    const suggestions = await generateBaseDesignSuggestions(input);
    res.json({ success: true, data: suggestions });
  } catch (err) {
    next(err);
  }
};

export const generateTemplateBaseDesignEndpoint = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { category, baseType } = req.body;

    if (!baseType) {
      throw new AppError("Base type is required", 400);
    }

    const template = await generateTemplateBaseDesign(category || "bracelet", baseType);
    res.json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
};
