import type { ConfirmationGate } from './types';

export const autoApprove: ConfirmationGate = {
  async request() {
    return 'approved';
  },
};

export function scriptedConfirmation(answer: 'approved' | 'rejected'): ConfirmationGate {
  return {
    async request() {
      return answer;
    },
  };
}
