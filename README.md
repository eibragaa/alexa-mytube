![Logo do Mytube: quadrado azul com um botão de play branco](assets/icon.svg)

Idioma deste documento: português do Brasil.

# Mytube — música no Echo por comando de voz

Pense nisto como uma cozinha pequena.

Você pede a música em voz alta. O Echo Pop anota o pedido. A skill na nuvem decide o que tocar. O relay na sua máquina vai até o YouTube e traz o som. A música chega de volta ao aparelho.

Nada de assinatura paga. Nada de cabos diferentes. Só uma skill pessoal, feita para uso doméstico.

> **AVISO IMPORTANTE — LEIA ANTES DE COMEÇAR**
>
> Este projeto não funciona só com baixar e instalar.
> Existem pré-requisitos obrigatórios. Sem eles, a skill pode até abrir e entender o pedido, mas fica em silêncio.
> Confira cada item da lista de pré-requisitos obrigatórios antes de seguir para a receita.

## Pré-requisitos obrigatórios

Não pule esta lista. Cada item é necessário para o som chegar ao aparelho.

- [ ] **Aparelho Echo em português do Brasil.** Echo Pop testado. Outros aparelhos ainda não testados. O aparelho precisa estar no Wi-Fi e vinculado à mesma conta Amazon da skill.
- [ ] **Conta Amazon Developer.** É grátis. Use a mesma conta Amazon do aplicativo Alexa.
- [ ] **Computador para o relay.** Pode ser Linux, Windows ou macOS. Precisa ter Node.js, Python e yt-dlp instalados. Precisa ficar ligado sempre que quiser ouvir música.
- [ ] **Endereço de internet que o YouTube aceite.** IP residencial funciona. IP de datacenter costuma ser bloqueado. O relay não roda dentro da Lambda.
- [ ] **HTTPS público na porta 443.** O relay escuta na porta 8766, mas a skill chama a porta 443. Use um túnel ou proxy com certificado válido. Sem isto, a nuvem não alcança o relay.
- [ ] **Variáveis de ambiente preenchidas.** `RELAY_HOST`, `YTM_TOKEN`, `YOUTUBE_API_KEY` e `YTDLP_PATH`. As duas primeiras precisam estar iguais na skill e no relay.
- [ ] **Frase secreta fora do repositório.** Arquivo `token.txt` ao lado de `relay.js`. Nunca envie esse arquivo para o GitHub.
- [ ] **Dependências da Lambda.** `ask-sdk-core`, `ask-sdk-model`, `ask-sdk-s3-persistence-adapter` e `aws-sdk`. Instale com `npm install` dentro da pasta `lambda`.
- [ ] **Interface Audio Player ativada.** Em Build, Interfaces, Audio Player. Salve e rode o build.
- [ ] **Nome de chamada com duas palavras.** Use `meu mytube`. Depois reconstrua o modelo.
- [ ] **Modelo de interação enviado.** Arquivo `pt-BR.json` enviado e build concluído com sucesso.
- [ ] **Endereço do áudio pelo yt-dlp.** O endereço da API interna do YouTube corta o som em um minuto. O relay precisa usar `resolve_url.py`.
- [ ] **Arquivo da estação.** `station.py` precisa estar ao lado de `relay.js`. Ele monta as listas de faixas relacionadas.

Se qualquer item estiver desmarcado, pare aqui. Volte depois de resolvê-lo.

## O que você pode falar

- “Alexa, abrir meu mytube”
- “tocar Shape of You”
- “tocar músicas de Ed Sheeran”
- “próxima”
- “anterior”
- “pausar”
- “continuar”
- “criar estação com Shape of You”
- “estação baseada em Emaús”
- “criar estação de Ed Sheeran”
- “pare”

O nome de chamada tem duas palavras: **meu mytube**. Isto não é detalhe. Alexa exige duas palavras. Com uma palavra só, ela entrega seu pedido para outro serviço de música.

Sem estação, a skill tocava até cinco resultados da busca e parava. Agora qualquer pedido de música cria a estação. Ela continua até você dizer “pare”.

## A estação, passo a passo

A estação é como ligar um rádio a partir de uma música.

1. Você pede uma música qualquer, ou uma estação de um artista.
2. A skill usa a música encontrada como semente.
3. O relay pede ao YouTube uma lista de faixas parecidas. A lista chega a cinquenta músicas.
4. A skill toca uma atrás da outra, sem precisar de novos comandos.
5. No fim da lista, ela busca outra leva e continua.
6. Você diz “pare” quando quiser silêncio.

Na estação por artista, a semente é a música mais popular do artista. Não é preciso dizer “criar estação”. O comando “tocar nome da música” já cria a lista. A estação usa o arquivo `station.py` no relay. Sem ele, a skill volta para a fila curta.

## Estado atual

A tabela a seguir registra o resultado do teste em cada aparelho.

| Aparelho | Situação |
|---|---|
| Echo Pop | Testado e funcionando em português do Brasil |
| Echo Dot | Ainda não testado |
| Echo Show | Ainda não testado |
| Echo Studio | Ainda não testado |
| Alexa no celular | Ainda não testado |

A skill não está no catálogo público. Ela funciona apenas na conta de desenvolvimento.

## Como funciona, sem termos difíceis

O diagrama a seguir mostra o caminho da voz até a música.

```mermaid
flowchart LR
  A[Voce fala] --> B[Echo Pop]
  B --> C[Skill na nuvem da Amazon]
  C --> D[Relay na sua maquina]
  D --> E[YouTube]
  E --> D --> C --> B
```

Descrição do diagrama: você fala. O Echo Pop envia o pedido. A skill na nuvem da Amazon consulta o relay na sua máquina. O relay busca o áudio no YouTube. O som volta pelo mesmo caminho até o aparelho.

A skill na nuvem é gratuita. Ela guarda a fila de músicas.

O relay é um programinha que roda na sua máquina. Ele busca o endereço do áudio e entrega o som. Sem ele, a nuvem não consegue buscar a música. O YouTube bloqueia o endereço da nuvem da Amazon.

## Receita para quem nunca programou

Siga em ordem. Não pule etapas.

### Passo 1 — Conferir os pré-requisitos

Volte à lista de pré-requisitos obrigatórios. Marque cada item antes de continuar.

Além disso, reserve dez minutos de calma.

### Passo 2 — Criar a skill

Entre no site de desenvolvedores da Amazon. Procure “Alexa Skills Kit”. Crie uma skill nova.

Escolha **Alexa-hosted**. Esta opção roda na nuvem e não cobra nada. Não escolha a opção própria da AWS neste momento.

Coloque o nome de exibição como **Mytube**. Coloque o nome de chamada como **meu mytube**.

### Passo 3 — Copiar os arquivos

Abra a pasta `lambda` deste projeto. Copie todos os arquivos dela para a pasta `lambda` da sua skill.

Abra `skill-package/skill.json`. Copie o conteúdo para o manifesto da sua skill. Substitua os valores entre colchetes pelos seus valores reais.

Abra `skill-package/interactionModels/custom/pt-BR.json`. Copie o conteúdo para o modelo de interação em português do Brasil.

Isto é como copiar uma receita para o seu caderno. Os arquivos já vêm prontos. Você só cola.

### Passo 4 — Ligar o rádio

No console da skill, entre em **Build**, depois em **Interfaces**. Ative **Audio Player**. Salve.

Sem isto, o Echo recusa o som. O simulador pode até mostrar que está certo, mas o aparelho fica mudo.

### Passo 5 — Montar o modelo

Selecione **Build Skill**. Espere terminar. O estado tem que mostrar sucesso.

Se usar a ferramenta de linha de comando, envie o modelo e confira o estado até aparecer sucesso.

### Passo 6 — Preparar o relay

No computador que ficará ligado:

1. Instale o Node.js.
2. Instale o Python e o yt-dlp.
3. Copie a pasta `relay` para um local permanente. Ela precisa conter `relay.js`, `resolve_url.py`, `station.py` e `proxy.js`.
4. Crie um arquivo `token.txt` dentro dela com uma frase secreta sua.
5. Rode `node relay.js`.
6. Publique a porta 8766 em HTTPS com um túnel ou proxy seu.

O arquivo `token.txt` fica fora deste repositório. Nunca coloque essa frase no GitHub.

O endereço público do relay entra na variável `RELAY_HOST`. O mesmo valor entra na variável `YTM_TOKEN`.

### Passo 7 — Testar

No simulador, fale “abrir meu mytube” primeiro. Depois fale “tocar Shape of You”.

No aparelho, espere um minuto após cada mudança. Fale “Alexa, abrir meu mytube”. Depois fale “tocar Shape of You”.

Para testar, fale “tocar Shape of You”. A estação começa sozinha. Diga “pare” para calar.

## Erros comuns e consertos

A tabela a seguir relaciona cada sintoma à sua causa e ao conserto.

| Sintoma | Causa provável | Conserto |
|---|---|---|
| A skill abre, entende o pedido, mas não toca | Algum pré-requisito faltando | Revise a lista de pré-requisitos obrigatórios |
| Alexa manda o pedido para Deezer ou Amazon Music | Nome de chamada com uma palavra só | Use duas palavras e reconstrua o modelo |
| O aparelho recusa o som | Audio Player desligado | Ative em Build, Interfaces, Audio Player |
| Nada aparece no aplicativo | Resposta só com áudio, sem fala | Deixe a skill falar “Tocando nome da música” junto com o áudio |
| O áudio não sai, mas o comando é entendido | Endereço de áudio limitado ao primeiro megabyte | Use o endereço do yt-dlp no relay |
| O som corta depois de um minuto | Endereço antigo da API interna do YouTube | Troque pelo resolvedor com yt-dlp |
| O relay responde 401 | Frase secreta diferente entre skill e relay | Ajuste `YTM_TOKEN` nos dois lados |
| A skill não encontra músicas | Chave de API vazia | Preencha `YOUTUBE_API_KEY` |
| O pedido cai em “não entendi” | Fala curta demais | Fale “tocar” antes do nome da música |
| A estação para depois de algumas músicas | Falta `station.py` ou falha na renovação da lista | Confira o arquivo e o endpoint `/station` no relay |
| A estação repete a mesma música | Lista do YouTube com poucas variações | Peça outra música como semente |

## Instruções para agentes de IA

Existe um guia curto em [docs/PARRA-AGENTES-IA.md](docs/PARRA-AGENTES-IA.md). Ele traz a ordem de trabalho, as verificações obrigatórias e as armadilhas já descobertas.

Resumo para um agente: não publique no catálogo, não escreva segredos em arquivo versionado, confirme o estado do deploy, e teste o endereço do áudio com `Range: bytes=0-`.

## Limites e avisos

Este projeto usa a API interna do YouTube para busca e o yt-dlp para o áudio. São caminhos não oficiais. Mudanças do YouTube podem quebrar a integração sem aviso.

Use apenas para consumo próprio. Não coloque anúncios. Não venda a skill. Não publique no catálogo com a palavra YouTube no nome sem permissão.

Não guarde tokens, chaves, números de conta ou endereços pessoais neste repositório. Os arquivos de exemplo usam apenas valores fictícios.

## Acessibilidade

Este documento segue o padrão AAA de leitura.

- A logo tem texto alternativo descritivo.
- O diagrama tem descrição em texto completo.
- Os títulos seguem ordem hierárquica, do primeiro ao terceiro nível.
- As instruções usam listas numeradas e marcáveis.
- Nenhuma informação depende só de cor.
- O azul da logo tem contraste de 8,78 para 1 com o branco, acima do mínimo AAA.
- Não há emojis nem abreviações de uso duvidoso.

## Licença

MIT. Veja o arquivo `LICENSE`.
