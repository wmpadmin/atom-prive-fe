import { useOperationsPeople } from "./operations-assignments";
import { StaffPicker } from "./staff-picker";

/**
 * Who in Operations looks after a client or prospect, chosen in its Add or Edit form as the relationship manager is
 * (29 Nov 2026): a box like the other choices that opens to tick one or more Operations people. Open only to the Head
 * of Operations (and the Admin); anyone else sees it greyed out, with who it is now.
 */
export function OperationsPicker({ id, value, onChange, disabled }: {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  disabled: boolean;
}) {
  const people = useOperationsPeople();
  return (
    <StaffPicker
      id={id}
      label="Operations people"
      people={(people.data ?? []).map((person) => ({
        ...person,
        note: `${person.looksAfter} ${person.looksAfter === 1 ? "client" : "clients"}`,
      }))}
      loading={people.isPending ? "Loading Operations people…" : null}
      none="Nobody holds the Operations role yet."
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  );
}
