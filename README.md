# Forja3D

Gerador grátis de modelos 3D. Você escreve o que quer (ou envia uma imagem), a IA cria o objeto em 3D, e você baixa o arquivo para usar em jogo ou imprimir na impressora 3D.

- **Site:** https://leonardoguimaraesmayer.github.io/forja3d/ (se o link não abrir, o GitHub Pages ainda precisa ser ativado para a pasta `site/`)
- **Código do site:** pasta `site/` (HTML e JavaScript puro, sem instalar nada)
- **IA:** Spaces gratuitos do Hugging Face (FLUX para imagem; TRELLIS, Hunyuan3D e Stable Fast 3D para o 3D)
- **Galeria e login:** Supabase (login por link no e-mail, só para salvar na galeria)
- **Gerar em lote pelo computador:** `backend/gerar.py`

## Como usar

1. Abra o site e escolha **Texto** ou **Imagem**.
2. Texto: escreva o objeto em inglês dá resultado melhor. Ex.: `knight in full plate armor with sword and shield, standing`.
3. Imagem: envie uma foto com fundo limpo e o objeto inteiro à vista.
4. Clique em **Forjar modelo** e espere 1 a 3 minutos.
5. Gire o modelo com o mouse. Use os botões **Cor**, **Argila**, **Malha** (ver os triângulos) e **Cores AMS** (ver as cores que a impressora vai usar).
6. Escolha a **Altura** em milímetros e baixe o arquivo que precisar.

Você também pode **arrastar um arquivo** para qualquer lugar da página:
- imagem: vira 3D pela IA;
- GLB, GLTF, OBJ, STL, PLY ou FBX: entra direto, sem IA, para você preparar para impressão.

## Quais arquivos baixar

| Botão | Para quê |
|---|---|
| **Pacote .zip** | Tudo junto: 3MF pintado, STL, OBJ, GLB, imagem conceito e um `LEIA-ME.txt` com as cores e a configuração. **Comece por aqui.** |
| **3MF cores** | Para Bambu Studio ou OrcaSlicer, já com as cores separadas por filamento. |
| **STL** | Impressão em uma cor só, em qualquer fatiador. |
| **OBJ** | Para editar em outro programa (Blender etc.). |
| **GLB** | Para jogos (Godot, Unity, Three.js), com textura colorida. |

Detalhes de impressão estão em [docs/IMPRESSAO.md](docs/IMPRESSAO.md).

## Como gerar com IA

O site tenta vários motores em ordem. Se um estiver ocupado ou sem cota, ele passa para o próximo e mostra qual está sendo usado.

- **Detalhe da malha:** 256, 384 ou 512 (Ultra, padrão). Mais detalhe demora mais.
- **Gerar textura colorida:** ligado por padrão. Desligue se só quiser a forma.
- **Avançado → Motor 3D:** Automático (tenta todos) ou um motor específico.
- **Avançado → Passos:** só para o Hunyuan; mais passos = mais demorado.

Se aparecer "Cota grátis de GPU esgotada", a cota do seu endereço de internet acabou. Veja [docs/GPU_GRATIS.md](docs/GPU_GRATIS.md) para ter mais cota ou usar sua própria GPU grátis.

## Como converter em quads (retopologia)

Quads são faces de 4 lados, o padrão para animar e editar com limpeza. O site **não** faz isso sozinho: o script `blender/quads.py` roda o Blender sem tela.

1. Instale o Blender (versão 4.5 ou 5.x).
2. Feche outros programas pesados. Esse processo usa muita memória. **No PC com 8 GB de RAM, rode uma coisa de cada vez.** Antes de começar, confira se o Blender já está aberto: nunca rode dois.
3. No PowerShell, na pasta do projeto:

```
blender -b -P blender/quads.py -- modelo.glb saida 60000 2048
```

- `modelo.glb`: o arquivo de entrada (GLB, GLTF, OBJ, FBX, STL ou PLY);
- `saida`: pasta onde os arquivos vão aparecer;
- `60000`: número de faces desejado (padrão 60000);
- `2048`: tamanho da textura (padrão 2048).

O script gera, na pasta de saída: `_quads.obj` e `_quads.fbx` (quads), `_jogo.glb`, `_impressao.stl`, `_cor.png` (textura) e um `.blend`. O tempo depende do modelo e do computador; é normal levar vários minutos.

## Como imprimir sem marcas de camada (Bambu / Orca)

Resumo: abra o `.3mf` do pacote, use altura de camada 0,08 a 0,12 mm com **Adaptativo** e ligue **Passar ferro** no topo. Os valores completos estão em [docs/IMPRESSAO.md](docs/IMPRESSAO.md).

## Multicor (AMS)

1. No site, escolha o número de **Cores (filamentos)** na área **Impressão 3D** (de 1 a 8, padrão 4).
2. Confira a lista de cores e a ordem (1, 2, 3...).
3. Baixe o **3MF cores**, ou o pacote `.zip`.
4. No Bambu Studio ou OrcaSlicer, carregue o `.3mf`. Cada cor já vem ligada a um filamento. Coloque no AMS os filamentos na mesma ordem do `LEIA-ME.txt`.

O site só consegue dar cores aproximadas: as cores vêm da textura e são reduzidas para a quantidade escolhida. Confira na pré-visualização antes de imprimir.

## Economizar material

- Use **Suavizar superfície** (ligado) para tirar o aspecto de facetas. Ele não muda o tamanho do modelo.
- Na impressão, use preenchimento de 10 a 15%, com 2 a 3 paredes.
- Na pasta **Impressão 3D**, a ficha mostra o volume e o peso estimado em PLA.
- Em multicor, use torre de limpeza menor e "Limpar no preenchimento".

## GPUs grátis (para gerar mais)

- **Token Hugging Face:** crie uma conta grátis em huggingface.co, gere um token de leitura e cole em **Avançado → Token Hugging Face**. Ele fica só no seu navegador e aumenta a cota.
- **Colab:** use o notebook `colab/servidor_forja3d.ipynb` e cole o link gerado em **Avançado → Servidor próprio**.
- **Kaggle:** ainda não há notebook pronto no projeto; veja a explicação em [docs/GPU_GRATIS.md](docs/GPU_GRATIS.md).

## Estrutura do projeto

- `site/`: o site (`index.html`, `style.css`, `app.js`, `motores.js`, `impressao.js`)
- `backend/`: `gerar.py` (gera em lote) e `testar_motores.py` (testa quais motores estão funcionando)
- `blender/quads.py`: retopologia em quads
- `colab/servidor_forja3d.ipynb`: servidor próprio com GPU do Colab
- `docs/`: documentação

## Limitações

- Os motores são Spaces grátis: podem ficar em fila ou sair do ar.
- O modelo da IA pode vir com furos ou partes soltas; a ficha de impressão avisa quando a malha não está fechada (o fatiador costuma consertar sozinho).
- Modelos da IA não saem perfeitos: confira antes de imprimir.
