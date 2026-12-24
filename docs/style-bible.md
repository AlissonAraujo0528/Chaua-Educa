# Bíblia Visual Oficial — Chauá Educa 3.0 (Massinha / Clay Stop-Motion)

Este documento define o **contrato estético oficial** do Chauá Educa, fiel à identidade visual já consagrada no jogo. Toda nova arte, spritesheet, camada de cenário, partícula ou elemento de interface deve obedecer às regras abaixo — mantendo **100% de coesão** com os personagens originais.

---

## 1. Estilo e Direção de Arte
- **Linguagem oficial:** **animação stop-motion em massinha / clay 3D** (plasticina fosca artesanal, volumes arredondados e esculpidos, leve textura tátil de modelagem à mão e iluminação suave de estúdio).
- **Sem contorno de tinta:** os atores e objetos **não usam traço preto ou marrom desenhado** (`hasInkOutline: false`). A leitura de silhueta vem de **volume, luz de recorte (*rim light*), sombra suave e contraste figura-fundo**.
- **Separação científica:** dentro do voo, tudo é modelado no estilo massinha/clay. Fotografias reais aparecem **apenas** na *Chauapédia* (caderno de campo), sempre com crédito e licença.
- **Luz e sombra:**
  - Direção fixa de luz principal: **cima-esquerda (`-35°`)**, temperatura quente (`#fff6d6`).
  - Sombras: **verde-azulado suave (`#224136` com transparência)** — nunca cinza neutro duro.
  - Acabamento: superfície fosca/acetinada de massinha (sem brilho plástico especular exagerado e sem ruído fotográfico).

---

## 2. Hierarquia de Contraste Figura-Fundo

| Plano | Saturação alvo | Acabamento / Leitura | Tokens |
| --- | ---: | --- | --- |
| **Céu e névoa** | 0% – 25% | Gradiente suave sem textura pesada | `ART_PALETTE.sky`, `ART_PALETTE.haze` |
| **Parallax distante (`far`)** | 20% – 35% | Véu atmosférico forte (`0.42`) | `ART_DEPTH_RECESSION.farDim` |
| **Parallax médio (`mid`)** | 30% – 45% | Véu atmosférico moderado (`0.24`) | `ART_DEPTH_RECESSION.midDim` |
| **Troncos, galhos e solo** | 45% – 62% | Volume esculpido com sombra verde-azulada | `ART_DEPTH_RECESSION.floorDim` |
| **Atores (Chauá, Cobra, Gavião)** | 80% – 100% | Massinha nítida + *rim light* `#fff6d6` | `ART_PALETTE.actorRim` |
| **Frutas, Sementes e Clareira** | 85% – 100% | Brilho quente sutil `#f4d35e` | `ART_PALETTE.collectibleGlow` |

**Regra de ouro:** o jogador deve distinguir o chauá, o obstáculo ativo, o predador e o próximo alimento em **menos de 150 ms** mesmo em tela de `320 × 480` ou sob luz solar externa.

---

## 3. Pipeline Único de Animação (Opção A — Spritesheets Padronizadas)
Toda nova spritesheet em `Chaua-Educa-main/public/` deve partir de **referência visual direta** dos arquivos de massinha originais (nunca do zero sem referência):
- **Célula mestre:** `512 × 512 px`, exportada em WebP com canal alpha (`VP8X`) respeitando a dimensão e pivô do manifesto.
- **Referências obrigatórias:**
  - **Chauá:** `Chaua-Educa-main/public/parrot/fly/flight.webp` (e `bite.webp`, `impact.webp`) — papagaio-chauá verde esmeralda voltado para a direita, testa vermelha, anel azul ao redor do olho, bico e pés alaranjados, pontas de asa escuras com detalhe vermelho.
  - **Gavião:** `Chaua-Educa-main/public/hawk/fly/flight.webp` (e `strike.webp`, `stunned.webp`) — ave de rapina marrom, cabeça clara, voltada para a esquerda.
  - **Cobra:** `Chaua-Educa-main/public/snake/base/idle.webp` (e `attack.webp`, `high.webp`, `sweep.webp`, `stunned.webp`).
  - **Efeitos táteis:** `Chaua-Educa-main/assets/v10/clay-breath.webp`, `clearing-soil.webp`, `sapling-growth.webp`.
- **Margem de respiro mínima:** `24 px` no mestre (`18 px` no runtime) — asas, cauda e bico nunca tocam a borda da célula.
- **Registro obrigatório:** atualizar `scripts/spritesheets.manifest.json`, `Chaua-Educa-main/js/asset-manifest.mjs`, `scripts/generate-collision-art.py` e validar com `node scripts/verify-current-spritesheets.cjs`.
- **Preservação de colisão:** nenhuma troca visual pode alterar retângulos/polígonos de `Chaua-Educa-main/js/engine.mjs`.

---

## 4. Paleta Oficial (Sazonal + Gameplay)
Centralizada em `Chaua-Educa-main/js/art-tokens.mjs` (fonte única consumida pelo renderizador PixiJS):
- **Primavera:** céu `#dfecd2` · névoa `#d7e7cc` · tint `#bdcf8c`
- **Verão:** céu `#e6e8c8` · névoa `#e3e4c3` · tint `#e4c16b`
- **Outono:** céu `#e9ddc2` · névoa `#e4d4b7` · tint `#507b63`
- **Inverno:** céu `#d3e1e0` · névoa `#c8d8dc` · tint `#8eb4bf`
- **Refúgio:** céu `#efe1bc` · névoa `#edd8b0` · tint `#92bf74`

---

## 5. Template de Prompt para Novas Artes (Massinha / Clay)
```text
3D clay stop-motion animation sprite sheet of [SUBJECT], matching the EXACT sculpted
plasticine/clay art style, proportions, matte hand-molded texture, colors, and soft
studio lighting of the provided reference image. NO ink outline, NO flat 2D drawing,
NO cartoon black borders, NO photorealistic fur/feathers. Warm key light from top-left
(-35°), soft green-blue ambient shadows, centered torso pivot with generous padding,
pure solid background for clean alpha extraction, zero text, zero grid lines, zero cast shadows.
```

## 6. Checklist de Aprovação Visual
- [ ] Parece **realmente modelado em massinha / clay stop-motion**, lado a lado com o `flight.webp` original.
- [ ] Zero contorno de tinta 2D (`#000` ou `#1e2d22`).
- [ ] Passa no teste de silhueta e de cobertura `>= 98%` das elipses de colisão.
- [ ] Nenhuma asa/cauda/ponta encosta na borda da célula.
- [ ] Fundo mais suave e dessaturado que atores e coletáveis nas 4 estações.
- [ ] `verify-current-spritesheets.cjs`, `validate-release.mjs`, `npm run typecheck`, `npm run lint` e `npm test` verdes.
