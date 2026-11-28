# Mytube — música no Echo por comando de voz

Pense nisto como uma cozinha pequena.

Você pede a música em voz alta. O Echo Pop anota o pedido. A skill na nuvem decide o que tocar. O relay na sua máquina vai até o YouTube e traz o som. A música chega de volta ao aparelho.

Nada de assinatura paga. Nada de cabos diferentes. Só uma skill pessoal, feita para uso doméstico.

## O que você pode falar

- “Alexa, abrir meu mytube”
- “tocar Shape of You”
- “tocar músicas de Ed Sheeran”
- “próxima”
- “anterior”
- “pausar”
- “continuar”

O nome de chamada tem duas palavras: **meu mytube**. Isto não é detalhe. Alexa exige duas palavras. Com uma palavra só, ela entrega seu pedido para outro serviço de música.

## Estado atual

| Aparelho | Situação |
|---|---|
| Echo Pop | Testado e funcionando em português do Brasil |
| Echo Dot | Ainda não testado |
| Echo Show | Ainda não testado |
| Echo Studio | Ainda não testado |
| Alexa no celular | Ainda não testado |

A skill não está no catálogo público. Ela funciona apenas na conta de desenvolvimento.

## Como funciona, sem termos difíceis

```mermaid
flowchart LR
  A[Voce fala] --> B[Echo Pop]
  B --> C[Skill na nuvem da Amazon]
  C --> D[Relay na sua maquina]
  D --> E[YouTube]
  E --> D --> C --> B
```

A skill na nuvem é gratuita. Ela guarda a fila de músicas.

O relay é um programinha que roda na sua máquina. Ele busca o endereço do áudio e entrega o som. Sem ele, a nuvem não consegue buscar a música. O YouTube bloqueia o endereço da nuvem da Amazon.

## Receita para quem nunca programou

Siga em ordem. Não pule etapas.

### Passo 1 — Preparar a mesa

Você precisa de:

- um aparelho Echo conectado no Wi-Fi de casa;
- uma conta Amazon Developer, que é grátis;
- um computador ligado, com internet, para rodar o relay;
- dez minutos de calma.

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

No console da skill, entre em **Build**, depois **Interfaces**. Ative **Audio Player**. Salve.

Sem isto, o Echo recusa o som. O simulador pode até mostrar que está certo, mas o aparelho fica mudo.

### Passo 5 — Montar o modelo

Clique em **Build Skill**. Espere terminar. O estado tem que mostrar sucesso.

Se usar a ferramenta de linha de comando, envie o modelo e confira o estado até aparecer sucesso.

### Passo 6 — Preparar o relay

No computador que ficará ligado:

1. Instale o Node.js.
2. Instale o Python e o yt-dlp.
3. Copie a pasta `relay` para um local permanente.
4. Crie um arquivo `token.txt` dentro dela com uma frase secreta sua.
5. Rode `node relay.js`.
6. Publique a porta 8766 em HTTPS com um túnel ou proxy seu.

O arquivo `token.txt` fica fora deste repositório. Nunca coloque essa frase no GitHub.

A URL pública do relay entra na variável `RELAY_HOST`. O mesmo valor entra na variável `YTM_TOKEN`.

### Passo 7 — Testar

No simulador, fale “abrir meu mytube” primeiro. Depois fale “tocar Shape of You”.

No aparelho, espere um minuto após cada mudança. Fale “Alexa, abrir meu mytube”. Depois fale “tocar Shape of You”.

## Erros comuns e consertos

| Sintoma | Causa provável | Conserto |
|---|---|---|
| Alexa manda o pedido para Deezer ou Amazon Music | Nome de chamada com uma palavra só | Use duas palavras e reconstrua o modelo |
| O aparelho recusa o som | Audio Player desligado | Ative em Build, Interfaces, Audio Player |
| Nada aparece no aplicativo | Resposta só com áudio, sem fala | Deixe a skill falar “Tocando nome da música” junto com o áudio |
| O áudio não sai, mas o comando é entendido | Endereço de áudio limitado ao primeiro megabyte | Use a URL do yt-dlp no relay |
| O som corta depois de um minuto | Endereço antigo da API interna do YouTube | Troque pelo resolvedor com yt-dlp |
| O relay responde 401 | Frase secreta diferente entre skill e relay | Ajuste `YTM_TOKEN` nos dois lados |
| A skill não encontra músicas | Chave de API vazia | Preencha `YOUTUBE_API_KEY` |
| O pedido cai em “não entendi” | Fala curta demais | Fale “tocar” antes do nome da música |

## Instruções para agentes de IA

Existe um guia curto em [docs/PARRA-AGENTES-IA.md](docs/PARRA-AGENTES-IA.md). Ele traz a ordem de trabalho, as verificações obrigatórias e as armadilhas já descobertas.

Resumo para um agente: não publique no catálogo, não escreva segredos em arquivo versionado, confirme o estado do deploy, e teste o endereço do áudio com `Range: bytes=0-`.

## Limites e avisos

Este projeto usa a API interna do YouTube para busca e o yt-dlp para o áudio. São caminhos não oficiais. Mudanças do YouTube podem quebrar a integração sem aviso.

Use apenas para consumo próprio. Não coloque anúncios. Não venda a skill. Não publique no catálogo com a palavra YouTube no nome sem permissão.

Não guarde tokens, chaves, números de conta ou endereços pessoais neste repositório. Os arquivos de exemplo usam apenas valores fictícios.

## Licença

MIT. Veja o arquivo `LICENSE`.
