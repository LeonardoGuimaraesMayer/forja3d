# Forja3D

Gerador gratuito de modelos 3D (texto ou imagem → malha texturizada) para jogos e impressão 3D.

- **Site:** `site/` (HTML + JS puro, hospedado no GitHub Pages)
- **IA:** Spaces gratuitos do Hugging Face — FLUX.1-schnell (imagem) e Hunyuan3D 2.1 (3D + textura PBR)
- **Banco/arquivos/login:** Supabase (projeto `forja3d`)
- **Exporta:** GLB (jogos), OBJ, STL em milímetros com Z para cima (fatiadores)
- `backend/gerar.py`: mesma pipeline em Python, para gerar em lote

Cota grátis de GPU é por visitante; com token Hugging Face (Avançado) a cota sobe.
