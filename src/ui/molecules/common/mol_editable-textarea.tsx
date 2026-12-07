import React, { useEffect, useState } from "react";

export interface MolEditableTextAreaProps {
  initialValue?: string;
  height?: string;
  onUpdate?: (val: string) => void;
}

export const MolEditableTextArea: React.FC<MolEditableTextAreaProps> = React.memo(
  ({ initialValue, height = "h-32", onUpdate }) => {
    const [value, setValue] = useState(initialValue || "");

    useEffect(() => {
      setValue(initialValue || "");
    }, [initialValue]);

    return (
      <textarea
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          onUpdate?.(e.target.value);
        }}
        className={`input-base w-full ${height} p-4 font-normal resize-none`}
      />
    );
  }
);

MolEditableTextArea.displayName = "MolEditableTextArea";
