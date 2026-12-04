import React, { useEffect, useRef, useState } from "react";
import { TextInput as NativeTextInput } from "react-native";

type Props = Omit<React.ComponentProps<typeof NativeTextInput>, "value"> & {
  value: string;
};

/**
 * iOS overwrites an in-progress IME composition with whatever `value` holds, so a
 * controlled field either commits the pinyin buffer ahead of the hanzi standing for it
 * or makes the candidate untappable. The native field keeps authority while it is
 * focused, and only takes text from the parent once the user is done with it.
 *
 * "Done with it" has one exception the parent must still reach: a value that differs
 * from what this field last reported upward is a deliberate programmatic edit — the
 * prompt cleared after a send, a default restored — not an echo of the user's typing.
 */
export function ImeTextInput({ value, onChangeText, onFocus, onBlur, editable, ...rest }: Props) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const emitted = useRef(value);

  useEffect(() => {
    const programmatic = value !== emitted.current;
    if (!focused.current || programmatic || editable === false) {
      emitted.current = value;
      setText(value);
    }
  }, [value, editable]);

  return (
    <NativeTextInput
      {...rest}
      editable={editable}
      value={text}
      onChangeText={(t) => {
        emitted.current = t;
        setText(t);
        onChangeText?.(t);
      }}
      onFocus={(e) => {
        focused.current = true;
        onFocus?.(e);
      }}
      onBlur={(e) => {
        focused.current = false;
        onBlur?.(e);
      }}
    />
  );
}
