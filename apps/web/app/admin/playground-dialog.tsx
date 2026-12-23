"use client";

import { useEffect, useRef } from "react";
import { Chat } from "@/app/c/[org]/[agent]/chat";
import styles from "@/app/c/[org]/[agent]/chat.module.css";

export function PlaygroundDialog(props: {
  agentId: string;
  name: string;
  consentText: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      onClose={props.onClose}
      onCancel={props.onClose}
      aria-label={`Test ${props.name}`}
    >
      <Chat
        name={props.name}
        consentText={props.consentText}
        playgroundAgentId={props.agentId}
        onClose={props.onClose}
      />
    </dialog>
  );
}
