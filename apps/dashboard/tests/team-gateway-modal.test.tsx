/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment jsdom
import { expect, describe, it, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { TeamGatewayModal } from '../app/(student)/student/events/[id]/components/TeamGatewayModal';
import * as useTeamsHook from '../hooks/useTeams';
import * as useEventFormFieldsHook from '../hooks/useEventFormFields';
import * as useProfileValuesHook from '../hooks/useProfileValues';
import { apiClient } from '../lib/api';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Mock next/navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/student/events/evt-100',
}));

// Mock hooks and api
vi.mock('../hooks/useTeams');
vi.mock('../hooks/useEventFormFields');
vi.mock('../hooks/useProfileValues');
vi.mock('../lib/api', () => ({
  apiClient: vi.fn(),
}));

describe('TeamGatewayModal: Registration Questionnaire in Team Registration Flow', () => {
  const eventId = 'evt-team-100';

  const mockQuestions = [
    {
      eventId,
      fieldDefinitionId: 'fdef-github',
      isRequired: true,
      order: 1,
      fieldDefinition: {
        id: 'fdef-github',
        key: 'github_handle',
        label: 'GitHub Username',
        fieldType: 'TEXT',
        isReusable: false,
        options: null,
      },
    },
    {
      eventId,
      fieldDefinitionId: 'fdef-portfolio',
      isRequired: false,
      order: 2,
      fieldDefinition: {
        id: 'fdef-portfolio',
        key: 'portfolio_url',
        label: 'Portfolio Link',
        fieldType: 'URL',
        isReusable: true,
        options: null,
      },
    },
    {
      eventId,
      fieldDefinitionId: 'fdef-experience',
      isRequired: true,
      order: 3,
      fieldDefinition: {
        id: 'fdef-experience',
        key: 'experience_years',
        label: 'Years Coding',
        fieldType: 'NUMBER',
        isReusable: false,
        options: null,
      },
    },
    {
      eventId,
      fieldDefinitionId: 'fdef-shirt',
      isRequired: true,
      order: 4,
      fieldDefinition: {
        id: 'fdef-shirt',
        key: 'shirt_size',
        label: 'Apparel Size',
        fieldType: 'SELECT',
        isReusable: true,
        options: ['S', 'M', 'L', 'XL'],
      },
    },
    {
      eventId,
      fieldDefinitionId: 'fdef-pref',
      isRequired: true,
      order: 5,
      fieldDefinition: {
        id: 'fdef-pref',
        key: 'dietary_pref',
        label: 'Dietary Preference',
        fieldType: 'RADIO',
        isReusable: false,
        options: ['Veg', 'Non-Veg', 'Vegan'],
      },
    },
    {
      eventId,
      fieldDefinitionId: 'fdef-skills',
      isRequired: true,
      order: 6,
      fieldDefinition: {
        id: 'fdef-skills',
        key: 'hackathon_skills',
        label: 'Skillset Focus',
        fieldType: 'MULTI_SELECT',
        isReusable: false,
        options: ['Frontend', 'Backend', 'Design'],
      },
    },
  ];

  const mockProfileValues = [
    {
      userId: 'user-leader-1',
      fieldDefinitionId: 'fdef-portfolio',
      value: 'https://mysite.io',
      fieldDefinition: mockQuestions[1].fieldDefinition as any,
    },
    {
      userId: 'user-leader-1',
      fieldDefinitionId: 'fdef-shirt',
      value: 'L',
      fieldDefinition: mockQuestions[3].fieldDefinition as any,
    },
  ];

  let mockCreateTeamMutate: any;
  let mockJoinTeamMutate: any;

  beforeEach(() => {
    vi.mocked(useEventFormFieldsHook.useEventFormFields).mockReturnValue({ data: [] } as any);
    vi.mocked(useProfileValuesHook.useProfileValues).mockReturnValue({ data: [] } as any);
    mockCreateTeamMutate = vi.fn();
    mockJoinTeamMutate = vi.fn();

    vi.spyOn(useTeamsHook, 'useCreateTeam').mockReturnValue({
      mutate: mockCreateTeamMutate,
      isPending: false,
    } as any);

    vi.spyOn(useTeamsHook, 'useJoinTeam').mockReturnValue({
      mutate: mockJoinTeamMutate,
      isPending: false,
    } as any);

    vi.spyOn(useTeamsHook, 'useTeamsList').mockReturnValue({
      data: {
        pages: [
          {
            data: [
              {
                id: 'team-existing-1',
                name: 'Neon Tigers',
                leader_id: 'leader-99',
                leader_name: 'Alex Rivera',
                member_count: 2,
                status: 'FORMING',
                members: [],
              },
            ],
          },
        ],
      },
      isLoading: false,
    } as any);
  });

  const renderModal = (isOpen = true, onClose = vi.fn()) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <TeamGatewayModal eventId={eventId} isOpen={isOpen} onClose={onClose} />
      </QueryClientProvider>
    );
  };

  it('1. Renders Gateway view with team actions', () => {
    vi.spyOn(useEventFormFieldsHook, 'useEventFormFields').mockReturnValue({
      data: mockQuestions as any,
      isLoading: false,
      isError: false,
    } as any);
    vi.spyOn(useProfileValuesHook, 'useProfileValues').mockReturnValue({
      data: mockProfileValues as any,
      isLoading: false,
    } as any);

    renderModal();

    expect(screen.getByText('Team registration')).toBeInTheDocument();
    expect(screen.getByText('Create a team')).toBeInTheDocument();
    expect(screen.getByText('Join existing team')).toBeInTheDocument();
  });

  it('2. Loads and renders all configured Registration Questionnaire questions in CREATE view', async () => {
    vi.spyOn(useEventFormFieldsHook, 'useEventFormFields').mockReturnValue({
      data: mockQuestions as any,
      isLoading: false,
      isError: false,
    } as any);
    vi.spyOn(useProfileValuesHook, 'useProfileValues').mockReturnValue({
      data: mockProfileValues as any,
      isLoading: false,
    } as any);

    renderModal();

    // Click Create a team
    fireEvent.click(screen.getByText('Create a team'));

    expect(screen.getByText('Create team')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a team name')).toBeInTheDocument();

    // Verify questionnaire section
    expect(screen.getByText('Registration details')).toBeInTheDocument();

    // Verify all 6 field types rendered
    expect(screen.getByText('GitHub Username')).toBeInTheDocument();
    expect(screen.getByText('Portfolio Link')).toBeInTheDocument();
    expect(screen.getByText('Years Coding')).toBeInTheDocument();
    expect(screen.getByText('Apparel Size')).toBeInTheDocument();
    expect(screen.getByText('Dietary Preference')).toBeInTheDocument();
    expect(screen.getByText('Skillset Focus')).toBeInTheDocument();

    // Verify pre-filled profile values
    const portfolioInput = screen.getByDisplayValue('https://mysite.io');
    expect(portfolioInput).toBeInTheDocument();

    const selectElement = screen.getByDisplayValue('L') as HTMLSelectElement;
    expect(selectElement.value).toBe('L');
  });

  it('3. Preserves clean registration without empty sections when NO questionnaire is configured', () => {
    vi.spyOn(useEventFormFieldsHook, 'useEventFormFields').mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    } as any);
    vi.spyOn(useProfileValuesHook, 'useProfileValues').mockReturnValue({
      data: [],
      isLoading: false,
    } as any);

    renderModal();

    fireEvent.click(screen.getByText('Create a team'));

    expect(screen.getByText('Create team')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a team name')).toBeInTheDocument();
    // Questionnaire section should NOT be rendered
    expect(screen.queryByText('Registration details')).not.toBeInTheDocument();
  });

  it('4. Blocks submission and renders inline validation errors when required fields are empty or invalid', async () => {
    vi.spyOn(useEventFormFieldsHook, 'useEventFormFields').mockReturnValue({
      data: mockQuestions as any,
      isLoading: false,
      isError: false,
    } as any);
    vi.spyOn(useProfileValuesHook, 'useProfileValues').mockReturnValue({
      data: [], // No pre-filled profile values
      isLoading: false,
    } as any);

    renderModal();

    fireEvent.click(screen.getByText('Create a team'));

    // Type team name
    const nameInput = screen.getByPlaceholderText('Enter a team name');
    fireEvent.change(nameInput, { target: { value: 'Code Phantoms' } });

    // Click Confirm without filling required questions
    fireEvent.click(screen.getByText('Confirm and create'));

    // Should NOT call createTeam
    expect(mockCreateTeamMutate).not.toHaveBeenCalled();

    // Should display in-UI validation alert banner
    expect(screen.getByText('Validation notice')).toBeInTheDocument();

    // Should display field-specific error messages
    expect(screen.getByText('"GitHub Username" is required.')).toBeInTheDocument();
    expect(screen.getByText('"Years Coding" is required.')).toBeInTheDocument();
  });

  it('5. Successfully creates team and passes responses payload when inputs are valid', async () => {
    vi.spyOn(useEventFormFieldsHook, 'useEventFormFields').mockReturnValue({
      data: mockQuestions as any,
      isLoading: false,
      isError: false,
    } as any);
    vi.spyOn(useProfileValuesHook, 'useProfileValues').mockReturnValue({
      data: mockProfileValues as any,
      isLoading: false,
    } as any);

    renderModal();

    fireEvent.click(screen.getByText('Create a team'));

    // Fill Squad Name
    fireEvent.change(screen.getByPlaceholderText('Enter a team name'), {
      target: { value: 'Quantum Hackers' },
    });

    // Fill GitHub Username (TEXT)
    const githubInput = screen.getByPlaceholderText('Type your response...');
    fireEvent.change(githubInput, { target: { value: 'torvalds' } });

    // Fill Years Coding (NUMBER)
    const numberInput = screen.getByPlaceholderText('0');
    fireEvent.change(numberInput, { target: { value: '5' } });

    // Select Radio Option 'Veg'
    fireEvent.click(screen.getByText('Veg'));

    // Toggle Multi-select Option 'Frontend' and 'Backend'
    fireEvent.click(screen.getByText('Frontend'));
    fireEvent.click(screen.getByText('Backend'));

    // Submit form
    fireEvent.click(screen.getByText('Confirm and create'));

    expect(mockCreateTeamMutate).toHaveBeenCalledTimes(1);
    const submittedPayload = mockCreateTeamMutate.mock.calls[0][0];

    expect(submittedPayload.name).toBe('Quantum Hackers');
    expect(submittedPayload.responses).toBeDefined();

    const responseMap = Object.fromEntries(
      submittedPayload.responses.map((r: any) => [r.fieldDefinitionId, r.value])
    );

    expect(responseMap['fdef-github']).toBe('torvalds');
    expect(responseMap['fdef-portfolio']).toBe('https://mysite.io'); // prefilled
    expect(responseMap['fdef-experience']).toBe('5');
    expect(responseMap['fdef-shirt']).toBe('L'); // prefilled
    expect(responseMap['fdef-pref']).toBe('Veg');
    expect(JSON.parse(responseMap['fdef-skills'])).toEqual(['Frontend', 'Backend']);
  });

  it('6. Verifies Team ID and renders questionnaire in CONFIRM_JOIN view before calling joinTeam', async () => {
    vi.spyOn(useEventFormFieldsHook, 'useEventFormFields').mockReturnValue({
      data: [mockQuestions[0]], // Just GitHub handle required
      isLoading: false,
      isError: false,
    } as any);
    vi.spyOn(useProfileValuesHook, 'useProfileValues').mockReturnValue({
      data: [],
      isLoading: false,
    } as any);

    const validSquadId = '11111111-2222-3333-4444-555555555555';
    vi.mocked(apiClient).mockResolvedValueOnce({
      id: validSquadId,
      name: 'Neon Tigers',
      leader_name: 'Alex Rivera',
      member_count: 2,
      event_id: eventId,
      maximum_team_size: 4,
      members: [],
    });

    renderModal();

    // Click Join existing team
    fireEvent.click(screen.getByText('Join existing team'));

    // Input team ID
    const input = screen.getByPlaceholderText('Paste your team ID');
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: `  ${validSquadId}  ` } });
    fireEvent.click(screen.getByText('Verify team ID'));

    // Await CONFIRM_JOIN view
    await waitFor(() => {
      expect(screen.getByText('Verified team')).toBeInTheDocument();
      expect(screen.getByText('Neon Tigers')).toBeInTheDocument();
      expect(screen.getByText(validSquadId)).toBeInTheDocument();
    });

    expect(screen.getByText('Your registration details')).toBeInTheDocument();
    expect(screen.getByText('GitHub Username')).toBeInTheDocument();

    // Clicking enlist without answering required question blocks submission
    fireEvent.click(screen.getByText('Confirm and join'));

    expect(mockJoinTeamMutate).not.toHaveBeenCalled();
    expect(screen.getByText('Validation notice')).toBeInTheDocument();

    // Answer question
    fireEvent.change(screen.getByPlaceholderText('Type your response...'), {
      target: { value: 'member_dev' },
    });

    // Submit enlistment
    fireEvent.click(screen.getByText('Confirm and join'));

    expect(mockJoinTeamMutate).toHaveBeenCalledTimes(1);
    const joinPayload = mockJoinTeamMutate.mock.calls[0][0];

    expect(joinPayload.teamId).toBe(validSquadId);
    expect(joinPayload.eventId).toBe(eventId);
    expect(joinPayload.responses).toEqual([
      { fieldDefinitionId: 'fdef-github', value: 'member_dev' },
    ]);
  });

  it('6b. Rejects invalid team ID format and missing input with clear inline error', async () => {
    renderModal();

    fireEvent.click(screen.getByText('Join existing team'));

    const verifyBtn = screen.getByText('Verify team ID');
    
    // Attempt with invalid UUID format
    const input = screen.getByPlaceholderText('Paste your team ID');
    fireEvent.change(input, { target: { value: 'not-a-uuid-123' } });
    fireEvent.click(verifyBtn);

    expect(screen.getByText('Verification error')).toBeInTheDocument();
    expect(screen.getByText(/Invalid team ID/i)).toBeInTheDocument();
    expect(apiClient).not.toHaveBeenCalled();
  });

  it('6c. Displays error when Squad does not belong to the event or is not found', async () => {
    vi.mocked(apiClient).mockRejectedValueOnce(new Error('This team does not belong to this event'));

    renderModal();

    fireEvent.click(screen.getByText('Join existing team'));

    const input = screen.getByPlaceholderText('Paste your team ID');
    fireEvent.change(input, { target: { value: '99999999-8888-7777-6666-555555555555' } });
    fireEvent.click(screen.getByText('Verify team ID'));

    await waitFor(() => {
      expect(screen.getByText('Verification error')).toBeInTheDocument();
      expect(screen.getByText(/This team does not belong to this event/i)).toBeInTheDocument();
    });
  });

  it('7. When isParticipantCapacityFull is true, allows forming teams but blocks joining registered teams', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TeamGatewayModal
          eventId={eventId}
          isOpen={true}
          onClose={vi.fn()}
          isParticipantCapacityFull={true}
        />
      </QueryClientProvider>
    );

    expect(screen.getByText('PARTICIPANT CAPACITY REACHED')).toBeInTheDocument();
    expect(screen.getByText(/registered teams cannot add more members/i)).toBeInTheDocument();

    const createBtn = screen.getByText('Create a team').closest('button');
    const joinBtn = screen.getByText('Join existing team').closest('button');

    expect(createBtn).toBeEnabled();
    expect(joinBtn).toBeEnabled();
    const id = '11111111-2222-3333-4444-555555555555';
    vi.mocked(apiClient).mockResolvedValueOnce({ id, name: 'At cap', event_id: eventId, status: 'REGISTERED', member_count: 2 });
    fireEvent.click(joinBtn!);
    fireEvent.change(screen.getByPlaceholderText('Paste your team ID'), { target: { value: id } });
    fireEvent.click(screen.getByText('Verify team ID'));
    expect(await screen.findByText('Confirm and join')).toBeDisabled();
    expect(mockJoinTeamMutate).not.toHaveBeenCalled();
  });

  it('8. When isTeamCapacityFull is true but participant capacity remains, notes waitlist and permits joining', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TeamGatewayModal
          eventId={eventId}
          isOpen={true}
          onClose={vi.fn()}
          isTeamCapacityFull={true}
          isParticipantCapacityFull={false}
        />
      </QueryClientProvider>
    );

    expect(screen.getByText('TEAM CAPACITY REACHED')).toBeInTheDocument();
    expect(screen.getByText(/they join the waitlist/i)).toBeInTheDocument();
    expect(screen.getByText(/Enter the team ID shared by your team leader/i)).toBeInTheDocument();

    const createBtn = screen.getByText('Create a team').closest('button');
    const joinBtn = screen.getByText('Join existing team').closest('button');

    expect(createBtn).not.toBeDisabled();
    expect(joinBtn).not.toBeDisabled();
  });
});
