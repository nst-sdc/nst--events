import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import { FieldDefinition } from './useFieldDefinitions';

export interface ProfileValue {
  userId: string;
  fieldDefinitionId: string;
  value: string;
  fieldDefinition: FieldDefinition;
}

export const useProfileValues = () => {
  return useQuery({
    queryKey: ['profileValues'],
    queryFn: async () => {
      const response = await apiClient<{ data: (ProfileValue & { field_definition_id?: string; user_id?: string })[] }>('/v1/users/me/profile-values');
      return response.data.map(value => ({
        ...value,
        fieldDefinitionId: value.fieldDefinitionId ?? value.field_definition_id ?? value.fieldDefinition?.id,
        userId: value.userId ?? value.user_id,
      }));
    },
  });
};
