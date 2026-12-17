# Imprimir modelos do Forja3D

Guia para Bambu Studio e OrcaSlicer. Os valores são sugestões de partida: teste com uma peça pequena antes de imprimir a grande.

## 1. Escolha o arquivo

| Situação | Arquivo |
|---|---|
| Impressora com AMS e várias cores | `NOME_Ncores.3mf` (vem no pacote `.zip` ou no botão **3MF cores**; N é o número de cores) |
| Uma cor só | `.stl` |
| Quer editar a malha antes | `.obj` |

O `.3mf` já traz as cores pintadas: cada cor vira um filamento. Você não precisa pintar à mão.

## 2. Tamanho

- **Altura** (campo no site, em mm): o padrão é 50 mm. Mude antes de baixar; o arquivo sai nesse tamanho.
- Miniaturas abaixo de 40 mm: use bico de 0,2 mm.

## 3. Qualidade sem marcas de camada

As "marcas de camada" são as linhas horizontais que aparecem em curvas. Para reduzi-las:

- **Altura de camada:** 0,08 mm para miniatura; 0,12 mm para peças maiores.
- **Altura de camada variável:** ligue e escolha **Adaptativo**. Ele usa camadas finas nas curvas e grossas nas partes retas, então fica fino sem demorar tanto.
- **Passar ferro (ironing):** ligue nas superfícies de cima. Ele alisa o topo.
- **Costura:** deixe em **Atrás** ou **Alinhada**, para a marca do ponto de início ficar escondida.
- **Velocidade da parede externa:** 50 a 80 mm/s. Mais lento deixa a parede mais limpa.

## 4. Suporte

- Tipo **Árvore (auto)**.
- Ângulo de 40°.
- Se der, use **só na placa**: gasta pouco filamento e sai fácil.

## 5. Economia de material

- Preenchimento (infill): 10 a 15%, padrão **giroide**.
- Paredes: 2 a 3.
- A ficha de impressão no site mostra o volume em cm³ e um peso estimado em PLA (15% de preenchimento e maciço). É uma estimativa.

## 6. Multicor (AMS)

- Confira a ordem dos filamentos no `LEIA-ME.txt` do pacote (1, 2, 3...). Coloque no AMS nessa ordem.
- Use torre de limpeza menor.
- Procure a opção **Limpar no preenchimento**: junta o filamento trocado no preenchimento, em vez de jogá-lo fora.
- As cores são aproximadas: o site reduz a textura para a quantidade de filamentos escolhida.

## 7. Malha aberta

Se a ficha avisar "malha com bordas abertas", o modelo tem furos pequenos. Ao abrir no Bambu Studio ou OrcaSlicer, aceite **consertar modelo**.

## 8. Teste rápido antes da peça grande

Imprima um cubo de 20 mm ou a própria miniatura em escala pequena. Confira: marcas de camada, suporte, cores e encaixe do AMS.
