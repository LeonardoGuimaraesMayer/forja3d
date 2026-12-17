# GPUs grátis para gerar modelos

O Forja3D usa placas de vídeo (GPU) que ficam em outros computadores. Há três jeitos de gerar mais sem pagar.

## 1. Token do Hugging Face (o mais fácil)

A cota grátis é por visitante, ou seja, por endereço de internet. Com um token seu, a cota aumenta.

1. Crie uma conta grátis em huggingface.co.
2. Vá em Settings → Access Tokens e crie um token de leitura (começa com `hf_`).
3. No site, abra **Avançado → Token Hugging Face** e cole o token.

O token fica só no seu navegador (no armazenamento local). Ele não é enviado a nenhum servidor do Forja3D.

Se aparecer "Cota grátis de GPU esgotada em todos os motores", espere algumas horas ou use uma das opções abaixo.

## 2. Servidor próprio no Google Colab (GPU T4 grátis)

O notebook `colab/servidor_forja3d.ipynb` roda o Hunyuan3D-2 mini em uma GPU T4 do Google. Como é o seu servidor, não há fila nem cota do Hugging Face.

Passo a passo:

1. Abra o notebook no Google Colab (envie o arquivo para o Colab ou abra pelo GitHub).
2. Menu **Ambiente de execução → Alterar tipo de ambiente → GPU T4**.
3. **Ambiente de execução → Executar tudo**. A primeira instalação leva cerca de 10 minutos.
4. No fim, aparece uma linha `COLE NO SITE: https://....trycloudflare.com`. Copie esse link.
5. No site, abra **Avançado → Servidor próprio** e cole o link. Depois clique em **Forjar modelo**. O servidor próprio é tentado primeiro.

Avisos:
- O link muda a cada vez que você roda o notebook; cole de novo.
- O Colab grátis desliga depois de algumas horas ou se ficar parado. Se o site der erro, rode o notebook de novo.
- Os modelos carregam na primeira execução; espere a linha "Uvicorn running" no último bloco.
- O notebook usa o modo de pouca memória (`--low_vram_mode`), então a qualidade é a do Hunyuan3D-2 mini.

## 3. Kaggle (não pronto)

O projeto **ainda não tem** um notebook para Kaggle. A ideia é a mesma do Colab: uma sessão com GPU, instalar o Hunyuan3D-2 e abrir um túnel (cloudflared) para um link público. Não foi testado; por isso não está no site como opção pronta. Se quiser montar, use o notebook do Colab como base.

## Quais motores o site tenta

Em **Avançado → Motor 3D**, a opção **Automático** tenta nesta ordem:

1. TRELLIS.2 (Microsoft)
2. Hunyuan3D 2.1 (Tencent)
3. Hunyuan3D 2.0 (Tencent)
4. TRELLIS (comunidade)
5. Stable Fast 3D (rápido)

Para a imagem conceito (texto → imagem): FLUX.1-schnell, depois FLUX.1-merged e FLUX.1-dev.

Se um motor falhar, o site passa para o próximo e mostra qual está em uso.

## Para gerar em lote no seu PC

`backend/gerar.py` faz o mesmo caminho pelo Python (FLUX + Hunyuan3D 2.1), sem o site:

```
python backend/gerar.py "knight in full plate armor, standing" saida
```

Ele usa os mesmos Spaces gratuitos, então tem a mesma cota. `backend/testar_motores.py` verifica quais motores estão respondendo.
