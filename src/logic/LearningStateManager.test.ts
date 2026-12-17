import { describe, expect, it } from 'vitest';
import { LearningStateManager } from '@/logic/LearningStateManager';
import type { ProgressProvider } from '@/infra/providers/ProgressProvider.interface';

const provider: ProgressProvider = {
  async getProgress() { throw new Error('unused'); },
  async saveProgress() { throw new Error('unused'); },
  async getLearningState() { return {}; },
  async saveLearningState() {},
  async getChapterProgress() { return null; },
  async updateChapterProgress() {},
};

describe('LearningStateManager speed', () => {
  it('raises the speed by five percent after a successful attempt', () => {
    const manager = new LearningStateManager(provider);
    manager.recordAttempt('item', true);
    expect(manager.getState('item').difficultyScaling.currentSpeedMultiplier).toBeCloseTo(1.05);
  });

  it('does not drop the speed below 1 after a failed attempt', () => {
    const manager = new LearningStateManager(provider);
    manager.recordAttempt('item', false);
    expect(manager.getState('item').difficultyScaling.currentSpeedMultiplier).toBe(1);
  });

  it('lowers a raised speed by five percent after a failed attempt', () => {
    const manager = new LearningStateManager(provider);
    manager.recordAttempt('item', true);
    manager.recordAttempt('item', true);
    const raised = manager.getState('item').difficultyScaling.currentSpeedMultiplier;
    manager.recordAttempt('item', false);
    expect(manager.getState('item').difficultyScaling.currentSpeedMultiplier).toBeCloseTo(raised * 0.95);
  });
});
