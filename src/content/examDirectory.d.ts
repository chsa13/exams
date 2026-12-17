declare module 'virtual:exam-directory' {
  import type { Exam } from './schema';

  export type ExamSummary = Pick<Exam, 'id' | 'short' | 'subject' | 'kind' | 'icon' | 'dates' | 'sessions' | 'when' | 'format' | 'scope' | 'levels' | 'star' | 'features'> & {
    progressKeys: Record<'basic' | 'all', { theory: string[]; gre: string[]; tasks: string[] }>;
  };

  export const examSummaries: ExamSummary[];
  export function loadExam(id: string): Promise<Exam>;
}
