import React from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { test, expect, vi, afterEach } from 'vitest';
import {
  ScoreSheetDrawer,
  type JudgeQueueItem,
  type RubricDef,
} from '@/components/tekron/hackathon/ScoreSheetDrawer';

const rubric: RubricDef = {
  id: 'r',
  round: 'ROUND_1_PPT',
  name: 'Screening',
  maxScore: 5,
  totalMarks: 100,
  eligibilityRule: 'Team meets requirements',
  eligibilityShort: 'Eligible',
  criteria: [
    {
      code: 'impact',
      label: 'Impact',
      description: '',
      weightPct: 100,
      levelDescriptions: [],
      sortOrder: 1,
    },
  ],
};
const item: JudgeQueueItem = {
  teamId: 'a',
  campusId: 'one',
  round: rubric.round,
  displayLabel: 'Team A',
  status: 'DRAFT',
  scores: { impact: 4 },
  weightedTotal: 80,
  eligibilityPass: true,
  overallComment: '',
  revision: 3,
  evaluationId: 'sheet',
  externalDeckUrl: '',
  repoUrl: '',
  demoUrl: '',
  problemSummary: '',
  agenticApproach: '',
};
const props = {
  item,
  rubric,
  onSaveField: vi.fn(),
  onSubmitSheet: vi.fn(),
  onNextUnscored: vi.fn(),
  savingField: null,
  submitting: false,
  onPrev: null,
  onNext: null,
  onClose: vi.fn(),
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
test('remarks and pending edits stay with their team', () => {
  const view = render(<ScoreSheetDrawer {...props} />);
  const box = view.getByRole('textbox');
  fireEvent.change(box, { target: { value: 'Team A remark' } });
  fireEvent.blur(box);
  view.rerender(
    <ScoreSheetDrawer
      {...props}
      item={{
        ...item,
        teamId: 'b',
        displayLabel: 'Team B',
        overallComment: 'Team B remark',
      }}
    />,
  );
  expect((view.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Team B remark');
  fireEvent.blur(view.getByRole('textbox'));
  expect(props.onSaveField).toHaveBeenCalledTimes(1);
  expect(props.onSaveField).toHaveBeenCalledWith(item, {
    field: 'overallComment',
    text: 'Team A remark',
  });
});
test('submit waits for a complete, saved and eligible decision', () => {
  const v = render(<ScoreSheetDrawer {...props} savingField="impact" />);
  const submit = () => v.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
  expect(submit().disabled).toBe(true);
  v.rerender(<ScoreSheetDrawer {...props} saveError="save failed" />);
  expect(submit().disabled).toBe(true);
  v.rerender(<ScoreSheetDrawer {...props} item={{ ...item, eligibilityPass: null }} />);
  expect(submit().disabled).toBe(true);
  v.rerender(<ScoreSheetDrawer {...props} item={{ ...item, scores: {}, weightedTotal: null }} />);
  expect(submit().disabled).toBe(true);
  v.rerender(<ScoreSheetDrawer {...props} />);
  expect(submit().disabled).toBe(false);
  fireEvent.click(submit());
  expect(props.onSubmitSheet).toHaveBeenCalledWith(item);
});

test('a successful score save cannot hide an unsaved remark', () => {
  const v = render(<ScoreSheetDrawer {...props} />);
  fireEvent.change(v.getByRole('textbox'), { target: { value: 'Check prototype' } });
  fireEvent.blur(v.getByRole('textbox'));
  v.rerender(<ScoreSheetDrawer {...props} saveError="Comment failed" />);
  const newer = { ...item, revision: 4 };
  v.rerender(<ScoreSheetDrawer {...props} item={newer} />);
  const submit = () => v.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
  expect(submit().disabled).toBe(true);
  v.rerender(
    <ScoreSheetDrawer {...props} item={{ ...newer, overallComment: 'Check prototype' }} />,
  );
  expect(submit().disabled).toBe(false);
});

test('judges can use the submitted video, slide deck and setup notes', () => {
  const view = render(
    <ScoreSheetDrawer
      {...props}
      item={{
        ...item,
        videoUrl: 'https://example.org/demo',
        finalDeckUrl: 'https://example.org/slides',
        setupInstructions: 'Run the example',
      }}
    />,
  );
  expect(view.getByRole('link', { name: 'Demo video' }).getAttribute('href')).toBe(
    'https://example.org/demo',
  );
  expect(view.getByRole('link', { name: 'Final slides' }).getAttribute('href')).toBe(
    'https://example.org/slides',
  );
  expect(view.getByText(/Run the example/)).toBeTruthy();
});
