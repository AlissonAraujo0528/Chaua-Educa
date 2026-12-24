# Bíblia Visual Oficial — Chauá Educa 3.0

Este documento define o **contrato estético único** do Chauá Educa. Toda nova arte,spritesheet, camada de cenário, partícula ou elemento de interface deve obedecer às regras abaixo — eliminando a mistura visual entre gerações antigas (`v3`–`v9`).

---

## 1. Estilo e Direção de Arte
- **Linguagem:** ilustração editorial de livro infantil brasileiro (guache/aquarela limpa com bordas bem definidas, texturas suaves e zero ruído fotográfico).
- **Separação científica:** dentro do voo, tudo é ilustrado nesta linguagem. Fotografias reais aparecem **apenas** na *Chauapédia* (caderno de campo), sempre com crédito e licença.
- **Espessura de contorno única:**
  - Mestre `512 × 512`: **`3 px`** (equivalente a `1.5–2 px` em tela).
  - Cor de contorno: **marrom-floresta escuro `#1e2d22`** — nunca preto puro `#000000`.
- **Luz e sombra:**
  - Direção fixa de luz solar: **cima-esquerda (`-35°`)**, temperatura quente (`#fff6d6`).
  - Sombras: **verde-azulado suave (`#224136` com transparência)** — nunca cinza neutro.

---

## 2. Hierarquia de Contraste Figura-Fundo

| Plano | Saturação alvo | Nitidez / Contorno | Tokens |
| --- | ---: | --- | --- |
| **Céu e névoa** | 0% – 25% | Sem contorno | `ART_PALETTE.sky`, `ART_PALETTE.haze` |
| **Parallax distante (`far`)** | 20% – 35% | Véu atmosférico forte (`0.42`) | `ART_DEPTH_RECESSION.far` |
| **Parallax médio (`mid`)** | 30% – 45% | Véu atmosférico moderado (`0.24`) | `ART_DEPTH_RECESSION.mid` |
| **Troncos, galhos e solo** | 45% – 62% | Contorno médio em `#1e2d22` | `ART_PALETTE.wood`, `ART_PALETTE.foliage` |
| **Atores (Chauá, Cobra, Gavião)** | 80% – 100% | Contorno pleno + *rim light* `#fff6d6` | `ART_PALETTE.actors` |
| **Frutas, Sementes e Clareira** | 85% – 100% | Brilho quente sutil `#f4d35e` | `ART_PALETTE.collectibleGlow` |

**Regra de ouro:** o jogador deve distinguir o chauá, o obstáculo ativo, o predador e o próximo alimento em **menos de 150 ms** mesmo em tela de `320 × 480` ou sob luz solar externa.

---

## 3. Pipeline Único de Animação (Opção A — Spritesheets Padronizadas)
Todas as futuras spritesheets em `Chaua-Educa-main/public/` seguem a mesma prancheta:
- **Célula mestre:** `512 × 512 px`, exportada em **`384 × 384 px` WebP (q82)** para runtime.
- **Pivô:** centro do torso (`0.5, 0.5`), linha de apoio consistente para animais terrestres (cobra).
- **Margem de respiro mínima:** `24 px` no mestre (`18 px` no runtime) — asas, cauda e bico nunca tocam a borda da célula.
- **Registro obrigatório:** atualizar `scripts/spritesheets.manifest.json` e `scripts/validate-release.mjs` após empacotar.
- **Preservação de colisão:** nenhuma troca visual pode alterar retângulos/polígonos de `Chaua-Educa-main/js/engine.mjs` ou `collision-art-data.mjs`.

### Ordem de substituição prevista
1. **Chauá (protagonista):** voo fluido (8 quadros), subida forte, planeio, piscada natural, cauda viva, alegria (coleta/chegada) e susto/impacto.
2. **Cobra:** `idle`, `attack`, `high`, `sweep` e `stunned` alinhados à mesma linha de chão e contorno `#1e2d22`.
3. **Gavião:** `flight`, `strike` e `stunned` com leitura imediata contra o céu.
4. **Inverno (15 estágios em `assets/Seasons/Winter/`):** consolidar dentro desta Bíblia Visual (geada fria leve `#c8d8dc`, menor saturação de fundo e peso reduzido no pacote).
5. **Poderes (`v4/feather.webp`, `v4/shield.webp`):** reilustração no traço único `#1e2d22`.

---

## 4. Paleta Oficial (Sazonal + Gameplay)
Os valores exatos ficam centralizados em `Chaua-Educa-main/js/art-tokens.mjs` (fonte única consumida pelo renderizador PixiJS):
- **Primavera:** céu `#dfecd2` · névoa `#d7e7cc` · tint `#bdcf8c`
- **Verão:** céu `#e6e8c8` · névoa `#e3e4c3` · tint `#e4c16b`
- **Outono:** céu `#e9ddc2` · névoa `#e4d4b7` · tint `#d4a26a`
- **Inverno:** céu `#d3e1e0` · névoa `#c8d8dc` · tint `#8eb4bf`
- **Refúgio:** céu `#efe1bc` · névoa `#edd8b0` · tint `#f4d35e`

---

## 5. Template de Prompt para Novas Artes
```text
Editorial Brazilian children's book gouache illustration of [SUBJECT],
Atlantic Forest (Mata Atlântica), clean hand-inked dark forest-brown outline (#1e2d22),
consistent 3px line weight on a 512x512 canvas, warm top-left sunlight (-35°),
soft cool green-blue shadows (#224136), centered torso pivot with 24px breathing margin,
transparent background, zero photorealistic noise, zero text or watermark.
```

## 6. Checklist de Aprovação Visual
- [ ] Passa no teste de silhueta (100% reconhecível preenchido em `#1e2d22`).
- [ ] Nenhuma asa/cauda/ponta encosta na borda da célula.
- [ ] Contorno em `#1e2d22` (sem preto puro `#000`).
- [ ] Fundo mais suave e dessaturado que o ator/coletável em todas as 4 estações.
- [ ] `npm run build`, `npm run typecheck`, `npm run lint`, `npm test` e `node scripts/validate-release.mjs` verdes.
