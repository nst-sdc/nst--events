import React, { useState } from 'react';
import { useTransferLeadership, Team, TeamMember } from '../../../../../../../hooks/useTeams';
import { Modal } from '../../../../../../../components/ui/Modal';
import s from '../../../../../../../components/student/events/Events.module.css';

interface TransferLeadershipModalProps {
  eventId: string;
  team: Team;
  isOpen: boolean;
  onClose: () => void;
}

export function TransferLeadershipModal({ eventId, team, isOpen, onClose }: TransferLeadershipModalProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { mutate: transferLeadership, isPending } = useTransferLeadership(eventId);

  const eligibleMembers = (team.members ?? []).filter((m: TeamMember) => m.user_id !== team.leader_id);

  if (!isOpen) return null;

  const handleTransfer = () => {
    setErrorMsg(null);
    if (!selectedMemberId) {
      setErrorMsg('Please select a member to transfer leadership to.');
      return;
    }

    transferLeadership(
      { teamId: team.id, newLeaderId: selectedMemberId },
      {
        onSuccess: () => {
          onClose();
          setSelectedMemberId(null);
        },
        onError: (err) => {
          setErrorMsg(err.message || 'Failed to transfer leadership. Please try again.');
        },
      }
    );
  };

  const handleClose = () => {
    if (!isPending) {
      onClose();
      setSelectedMemberId(null);
      setErrorMsg(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Transfer leadership">
      <div className={s.stack} style={{ padding: 24 }}>
        <p>Choose the next leader of {team.name}. You’ll stay on the team as a member.</p>
        {errorMsg && <p role="alert">{errorMsg}</p>}
        <fieldset disabled={isPending} className={s.stack}>
          <legend className={s.eyebrow}>New team leader</legend>
          {eligibleMembers.map((member) => (
            <label key={member.user_id} className={s.row}>
              <input
                type="radio"
                name="leader"
                checked={selectedMemberId === member.user_id}
                onChange={() => setSelectedMemberId(member.user_id)}
              />
              {member.full_name || 'Team member'}
            </label>
          ))}
        </fieldset>
        <div className={s.actions}>
          <button className={s.button} onClick={handleClose} disabled={isPending}>
            Cancel
          </button>
          <button
            className={s.primary}
            onClick={handleTransfer}
            disabled={isPending || !eligibleMembers.some((member) => member.user_id === selectedMemberId)}
          >
            {isPending ? 'Transferring…' : 'Transfer leadership'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
