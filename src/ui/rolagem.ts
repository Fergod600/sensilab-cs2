/**
 * Efeitos de rolagem das telas longas (resultado):
 * - a foto de fundo sobe com a página, na metade da velocidade do texto (`--rolagem-px`), e escurece até o preto
 *   (`--rolagem`, 0–1);
 * - os blocos que começam abaixo da tela aparecem deslizando quando entram nela, uma vez só.
 * Com "reduzir movimento" no sistema (no Windows, "Efeitos de animação" desligado), a foto rola junto com a página,
 * sem movimento relativo ao texto, e os blocos só aparecem (o CSS desliga as transições).
 */

/**
 * Quanto da rolagem já andou, de 0 (topo) a 1 (fim da página): a foto some no preto perto do histórico. Em página
 * curta, o 1 só chega depois de 1,2 altura de tela, para a foto não apagar de uma vez.
 */
export function progressoRolagem(scrollY: number, alturaJanela: number, rolavel = 0): number {
  const total = Math.max(1.2 * alturaJanela, rolavel);
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, scrollY / total));
}

/** Liga o fundo que acompanha a rolagem. Chamar uma vez ao abrir a página. */
export function ligarFundoRolagem(): void {
  const raiz = document.documentElement;
  const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  // fração da rolagem que a foto acompanha: 0,55 = profundidade (sobe mais devagar que o texto); 1 = rola junto com
  // a página. Com "reduzir movimento" vale 1: a sensação de descer continua, sem a foto andar diferente do texto
  const pintarMov = (): void => raiz.style.setProperty('--rolagem-fator', semMovimento.matches ? '1' : '0.55');
  pintarMov();
  semMovimento.addEventListener('change', pintarMov);
  let pendente = false;
  const pintar = (): void => {
    pendente = false;
    const rolavel = raiz.scrollHeight - window.innerHeight;
    raiz.style.setProperty('--rolagem', progressoRolagem(window.scrollY, window.innerHeight, rolavel).toFixed(4));
    raiz.style.setProperty('--rolagem-px', String(Math.max(0, Math.round(window.scrollY))));
  };
  const agendar = (): void => {
    if (pendente) return;
    pendente = true;
    requestAnimationFrame(pintar);
  };
  window.addEventListener('scroll', agendar, { passive: true });
  window.addEventListener('resize', agendar, { passive: true });
  pintar();
}

/** Blocos de `.coluna` que começam abaixo da tela aparecem deslizando ao entrar nela. */
export function revelarAoRolar(raiz: HTMLElement): void {
  if (typeof IntersectionObserver === 'undefined') return;
  const coluna = raiz.querySelector('.coluna');
  if (!coluna) return;
  const abaixo = [...coluna.children].filter(
    (b): b is HTMLElement => b instanceof HTMLElement && b.getBoundingClientRect().top > window.innerHeight,
  );
  if (!abaixo.length) return;
  const obs = new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('visivel');
        obs.unobserve(e.target);
      }
    },
    { threshold: 0.12 },
  );
  for (const b of abaixo) {
    b.classList.add('revelar');
    obs.observe(b);
  }
}
