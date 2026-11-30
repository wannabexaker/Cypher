import type { FormEvent } from "react";

// React 19 resets a <form action={fn}> once the action finishes, which wipes
// what the user typed when the server rejects it. Submitting through onSubmit
// keeps the fields as they were.
export function submitWith(handler: (data: FormData) => unknown) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handler(new FormData(event.currentTarget));
  };
}
