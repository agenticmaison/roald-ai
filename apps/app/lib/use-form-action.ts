"use client";

import { type FormEvent, startTransition, useActionState } from "react";

/**
 * useActionState for a form that keeps what was typed when the action comes
 * back with an error. React empties a form after `<form action>`.
 */
export const useFormAction = <State>(
  action: (
    previous: Awaited<State>,
    formData: FormData
  ) => State | Promise<State>,
  initial: Awaited<State>
) => {
  const [state, run, pending] = useActionState(action, initial);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => run(formData));
  };
  return [state, onSubmit, pending] as const;
};
