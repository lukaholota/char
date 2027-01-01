import type { PersonForm } from "./actors/people";

/// Герой у подобі лишається собою: імʼя його, а форма — лише примітка.
export const FormNote = ({ form }: { form: PersonForm | null }) => (form ? <span className="block truncate text-xs text-slate-400">у подобі: {form.name}</span> : null);
