import { firstLine } from '../features/markdown/markdown';
import type { Rule } from './types';

/** The rule's title; rules made before titles existed use their first line. */
export function ruleTitle(rule: Pick<Rule, 'title' | 'text'>): string {
  return rule.title || firstLine(rule.text) || 'Rule';
}

/** Most images one rule can have (the server enforces the same limit). */
export const MAX_RULE_IMAGES = 20;
