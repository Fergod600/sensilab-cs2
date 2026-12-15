/**
 * Dados brutos de um teste (trajetória da mira, alvos, tracking de cada rodada), para o jogador baixar e enviar como
 * feedback. Ficam só na memória enquanto o resultado está na tela: nada é enviado sozinho para lugar nenhum.
 * O formato é o mesmo da gravação de desenvolvimento ({ versao, rodadas }), para os scripts de análise lerem os dois.
 */
import type { RegistroRodada } from '../aim/types';
import { CURVA_VERSAO, PONTUACAO_VERSAO } from './history';

export interface RodadaBruta {
  quando: string;
  jogoId: string;
  titulo: string | null;
  preset: { id: number; nome: string; seed: number };
  /** Configuração do usuário na hora (DPI, resolução, modo, calibração...). */
  config: unknown;
  registro: RegistroRodada;
}

/** O que o teste concluiu, junto com as rodadas, para quem analisa saber o que o app sugeriu. */
export interface ResultadoBruto {
  tipo: 'rapido' | 'preciso';
  sensAtual: number;
  sensRecomendada: number;
  [extra: string]: unknown;
}

export interface ArquivoBruto {
  versao: 1;
  origem: 'feedback';
  geradoEm: string;
  /** qual lógica gerou a sugestão: commit do deploy e versões dos cálculos */
  app: { commit: string; curvaVersao: number; pontuacaoVersao: number };
  /** código aleatório deste navegador: junta os testes da mesma pessoa sem nome nem e-mail */
  jogadorId: string;
  resultado: ResultadoBruto;
  rodadas: RodadaBruta[];
}

const CHAVE_ID = 'sensilab-jogador-id';

/** Código anônimo do jogador neste navegador (criado no primeiro uso). */
export function jogadorId(): string {
  try {
    let id = localStorage.getItem(CHAVE_ID);
    if (!id) {
      id = crypto.randomUUID().slice(0, 8);
      localStorage.setItem(CHAVE_ID, id);
    }
    return id;
  } catch {
    return 'sem-id';
  }
}

const commitApp = (): string => (import.meta.env.VERCEL_GIT_COMMIT_SHA as string | undefined)?.slice(0, 7) ?? (import.meta.env.DEV ? 'dev' : 'local');

/** Arredonda para o JSON não ficar gigante: ângulos com 4 casas, tempo com 2. */
const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export function compactar(reg: RegistroRodada): RegistroRodada {
  return {
    ...reg,
    alvos: reg.alvos.map((a) => ({
      ...a,
      amostras: a.amostras.map((s) => ({ t: r2(s.t), yaw: r4(s.yaw), pitch: r4(s.pitch) })),
      ...(a.errosClique ? { errosClique: a.errosClique.map((s) => ({ t: r2(s.t), yaw: r4(s.yaw), pitch: r4(s.pitch) })) } : {}),
    })),
    tracking: reg.tracking.map((f) => ({
      ...f,
      t: r2(f.t),
      yaw: r4(f.yaw),
      pitch: r4(f.pitch),
      alvoYaw: r4(f.alvoYaw),
      alvoPitch: r4(f.alvoPitch),
    })),
  };
}

export function rodadaBruta(meta: Omit<RodadaBruta, 'quando' | 'registro'>, reg: RegistroRodada, quando = new Date()): RodadaBruta {
  return { quando: quando.toISOString(), ...meta, registro: compactar(reg) };
}

export function arquivoFeedback(
  rodadas: readonly RodadaBruta[],
  resultado: ResultadoBruto,
  agora = new Date(),
  id = jogadorId(),
): ArquivoBruto {
  return {
    versao: 1,
    origem: 'feedback',
    geradoEm: agora.toISOString(),
    app: { commit: commitApp(), curvaVersao: CURVA_VERSAO, pontuacaoVersao: PONTUACAO_VERSAO },
    jogadorId: id,
    resultado,
    rodadas: [...rodadas],
  };
}

/** sensilab-feedback-AAAAMMDD-HHMM.json */
export function nomeArquivo(prefixo: string, d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${prefixo}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

/** Baixa um objeto como arquivo JSON no computador do jogador. */
export function baixarJson(dados: unknown, nome: string): void {
  const blob = new Blob([JSON.stringify(dados)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
