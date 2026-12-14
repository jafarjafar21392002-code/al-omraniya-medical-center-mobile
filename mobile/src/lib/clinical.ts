export function extraClinicalFields(medications: number, diagnoses: number) {
  const rows: { key: string; type?: string; required?: boolean }[] = [];
  for (let i = 1; i < diagnoses; i++)
    rows.push(
      { key: "diagnosis_" + i, type: "textarea" },
      { key: "code_" + i, required: false },
    );
  for (let i = 1; i < medications; i++)
    for (const key of [
      "medication_name",
      "dosage",
      "frequency",
      "duration_days",
      "instructions",
    ])
      rows.push({
        key: key + "_" + i,
        type: key === "duration_days" ? "number" : "text",
        required: false,
      });
  return rows;
}
export function clinicalItems(values: Record<string, string>) {
  const medications = Math.min(30, Number(values.medication_count) || 1),
    count = Math.min(30, Number(values.diagnosis_count) || 1);
  return {
    prescription_items: Array.from({ length: medications }, (_, i) => {
      const suffix = i ? "_" + i : "";
      return {
        medication_name: values["medication_name" + suffix],
        dosage: values["dosage" + suffix],
        frequency: values["frequency" + suffix],
        duration_days: Number(values["duration_days" + suffix]),
        instructions: values["instructions" + suffix] || "",
      };
    }).filter((i) => i.medication_name?.trim()),
    diagnoses: Array.from({ length: count }, (_, i) => {
      const suffix = i ? "_" + i : "";
      return {
        description: values["diagnosis" + suffix],
        code: values["code" + suffix] || undefined,
      };
    }).filter((i) => i.description?.trim()),
  };
}
