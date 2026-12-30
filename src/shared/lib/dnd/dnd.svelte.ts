export type DnDState = {
  is_dragging: boolean;
  source: unknown;
  target: unknown;
  source_scope: string;
  valid_droppable: boolean;
};

export const dnd_state = $state<DnDState>({
  is_dragging: false,
  source: null,
  target: null,
  source_scope: "",
  valid_droppable: false,
});
