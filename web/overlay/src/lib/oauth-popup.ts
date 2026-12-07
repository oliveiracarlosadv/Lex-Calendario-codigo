"use client";

import { startGoogleLogin } from "@/infrastructure/web/google";

/** Versão web: o login abre na própria tela, o que funciona também no app instalado no celular. */
export function openOAuthWindow(_provider: "google" | "microsoft", opts: { gmail?: boolean; agendas?: boolean } = {}) {
  startGoogleLogin({ agendas: opts.agendas });
}

export interface OAuthResultMessage {
  type: "lex-oauth";
  provider: string;
  status: "conectado" | "erro" | "cancelado";
}
