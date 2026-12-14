# Registro de decisões

Decisões tomadas de forma autônoma durante o desenvolvimento. Cada uma pode ser revista.

1. **Stack: Vite + TypeScript strict + Three.js + Vitest, sem framework de UI.** Three.js dá `PerspectiveCamera`
   com FOV vertical (projeção igual à do jogo); a UI tem só 3 telas, então TS puro basta.
2. **Gráficos em SVG feito à mão**, sem biblioteca de gráficos.
3. **FOV vertical fixo em 73,74°** (90° horizontais em 4:3, Hor+). O aspecto da câmera muda conforme a proporção.
4. **4:3 esticado**: renderiza em 4:3 e estica o canvas via CSS até a área 16:9 — reproduz a percepção de 1,333×.
5. **DPI não entra na rotação**: o navegador entrega counts; DPI é usado só para eDPI, cm/360 e calibração.
6. **Calibração opcional de counts** (fator multiplicador sobre `movementX/Y`) por causa do possível escalonamento
   por `devicePixelRatio` no Chrome. Padrão = 1.
7. **Entrada de movimento**: `pointerrawupdate` quando disponível; senão `mousemove`. Nunca os dois.
8. **Seed determinística** para o roteiro de alvos, para que rodadas sejam comparáveis (modo refinar).
9. **Pesos do algoritmo de sugestão** (heurísticos, ajustáveis em `src/analysis/suggest.ts`):
   overshoot−undershoot 0,45; oscilação 0,20; jitter 0,15; tracking 0,20; zona morta |viés| < 0,08;
   fator = clamp(1 − 0,5·viés, 0,85, 1,15).
10. **Faixa de referência dos pros**: 42–55 cm/360 (metade central, SteamDB/ProSettings dez/2026), apenas informativa.
11. **Zoom sensitivity ratio** é só exibido/salvo; o teste não tem escopo (FOVs de escopo sem fonte oficial).
12. **Mobile/touch**: bloqueia o teste e mostra aviso.
