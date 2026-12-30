import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import { FieldDefinition } from './useFieldDefinitions';

export interface EventFormField {
  eventId: string;
  fieldDefinitionId: string;
  isRequired: boolean;
  order: number;
  fieldDefinition: FieldDefinition;
}

type FlatRegistrationField = {
  field_definition_id: string;
  is_required: boolean;
  display_order: number;
  label: string;
  key: string;
  field_type: FieldDefinition['fieldType'];
  options: string[] | null;
};

export const useEventFormFields = (eventId: string) => {
  return useQuery({
    queryKey: ['eventFormFields', eventId],
    queryFn: async () => {
      const response = await apiClient<{ data: (EventFormField | FlatRegistrationField)[] }>(`/v1/events/${eventId}/form-fields`);
      return response.data.map((field): EventFormField => {
        if ('fieldDefinition' in field) {
          if (!field.fieldDefinitionId || !field.fieldDefinition?.fieldType) throw new Error('Incomplete registration question');
          return field;
        }
        if (!field.field_definition_id || !field.field_type) throw new Error('Incomplete registration question');
        return {
          eventId, fieldDefinitionId: field.field_definition_id,
          isRequired: field.is_required, order: field.display_order,
          fieldDefinition: {
            id: field.field_definition_id, label: field.label, key: field.key, fieldType: field.field_type,
            options: field.options, isReusable: false, createdAt: '', createdByClubId: null,
          },
        };
      });
    },
    enabled: !!eventId,
  });
};

export interface UpdateEventFormFieldItem {
  fieldDefinitionId?: string;
  definition?: {
    key: string;
    label: string;
    fieldType: string;
    options?: string[];
    isReusable?: boolean;
  };
  isRequired: boolean;
  order: number;
}

export const useUpdateEventFormFields = (eventId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { fields: (UpdateEventFormFieldItem | Omit<EventFormField, 'eventId' | 'fieldDefinition'>)[] }) => {
      const response = await apiClient<{ data: EventFormField[] }>(`/v1/events/${eventId}/form-fields`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['eventFormFields', eventId] });
      queryClient.invalidateQueries({ queryKey: ['fieldDefinitions'] });
    },
  });
};
