# Guia curto para agentes de IA

Use este guia quando precisar montar, consertar ou explicar a skill Mytube.

## Estado conhecido

- Skill pessoal, Alexa-hosted, em português do Brasil.
- Nome de chamada: duas palavras. Uma palavra só é roteada para música embutida.
- Echo Pop testado e funcionando. Outros aparelhos ainda não testados.
- A skill não está publicada no catálogo. Mantenha assim.
- Relay e proxy rodam como processos temporários. Se a máquina reiniciar, param.
- Estação contínua ativa: `station.py` no relay e duas intents novas, uma por música e uma por artista.
- Pedido comum de música cria a estação automaticamente. Não é preciso pedir uma lista.
- A estação toca cinquenta faixas e renova a lista no fim. “pare” encerra.

## Pré-requisitos que costumam faltar

Antes de qualquer diagnóstico, confirme estes itens. A ausência de um deles explica a maioria dos casos de skill que abre, entende o pedido, mas não toca.

- Aparelho Echo no mesmo país e na mesma conta Amazon da skill.
- Computador ligado com Node.js, Python e yt-dlp instalados.
- Endereço de internet aceito pelo YouTube. IP de datacenter costuma ser bloqueado.
- HTTPS público na porta 443 até o relay na porta 8766. Sem isto, a Lambda não alcança o relay.
- `RELAY_HOST`, `YTM_TOKEN`, `YOUTUBE_API_KEY` e `YTDLP_PATH` preenchidos. Os dois primeiros precisam ser iguais na skill e no relay.
- Arquivo `token.txt` fora do repositório.
- Dependências npm instaladas dentro da pasta `lambda`.
- Interface Audio Player ativada e build concluído com sucesso.
- Nome de chamada com duas palavras e modelo reconstruído.
- Arquivo `resolve_url.py` em uso no relay, no lugar do endereço da API interna.
- Arquivo `station.py` ao lado de `relay.js`, com o endpoint `/station` protegido pelo mesmo token.

Não prossiga com mudanças de código enquanto qualquer item estiver em falta.

## Regras de ouro

1. Não escreva token, chave, identificador de conta, endereço de rede ou dado pessoal em arquivo versionado.
2. Não publique a skill no catálogo sem pedido explícito.
3. Não use agendamento externo. Use apenas agendamento da própria plataforma do agente.
4. Não troque o resolvedor por uma versão que rode dentro da Lambda. O endereço da nuvem é bloqueado.
5. Não confie no simulador para reprodução. Teste o endereço do áudio diretamente.
6. Não avance o índice salvo da fila ao enfileirar. Avance quando `PlaybackStarted` chegar, lendo o número no token.
7. Para estação, use a lista Mix do YouTube, com prefixo `RD` no identificador do vídeo. A lista de rádio do YouTube Music, com prefixo `RDAMVM`, falha com “tipo de lista não visível”.

## Ordem de trabalho

1. Leia o estado atual antes de mexer. Confirme o deploy e o modelo.
2. Confirme que a interface Audio Player está ligada no manifesto e no console.
3. Confirme que o nome de chamada tem duas palavras e reconstrua o modelo.
4. Confirme que a resposta fala uma frase curta junto com o diretivo de áudio.
5. Confirme que a URL entregue ao Echo aponta para o relay, não para o YouTube.
6. Teste o relay com `curl -r 0-` e com um offset no meio do arquivo.
7. Confirme status 206, tipo de conteúdo de áudio e tamanho total correto.
8. Só então peça um teste no aparelho.
9. Se o pedido for de estação, confirme que `/station` devolve cinquenta faixas e que o token de cada faixa tem o formato `identificador:indice`.

## Comandos de verificação

Status do deploy e do modelo, filtrando campos de estado:

```bash
ask smapi get-skill-status -s SEU_SKILL_ID
```

Teste do áudio como o aparelho pede:

```bash
curl -4 -sS -D - -o /dev/null -r 0- \
  https://SEU_RELAY/relay/stream?videoId=ID_DO_VIDEO
```

Teste de um trecho no meio:

```bash
curl -4 -sS -D - -o /dev/null -r 2000000-2000099 \
  https://SEU_RELAY/relay/stream?videoId=ID_DO_VIDEO
```

Resposta esperada: `HTTP/2 206`, `content-type: audio/mp4`, `content-range` com o tamanho total do arquivo.

Lista da estação, protegida pelo mesmo token:

```bash
curl -4 -sS --max-time 60 -H "x-ytm-token: SEU_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"videoId":"ID_DO_VIDEO","limit":50}' \
  https://SEU_RELAY/relay/station
```

Resposta esperada: JSON com `tracks` e cinquenta faixas. Sem token, o relay responde 401.

Testes locais da skill:

```bash
cd lambda && npm test
```

## Armadilhas já descobertas

- A URL da API interna do YouTube serve só o primeiro megabyte. Com `Range: bytes=0-`, ela responde 403. Isto deixa o Echo em silêncio.
- O resolvedor com yt-dlp devolve uma URL que aceita o arquivo inteiro em qualquer offset. Cacheie por cerca de quatro horas.
- O relay precisa responder HEAD. Um 401 no HEAD bloqueia o aparelho antes do GET.
- O manifesto local pode ficar diferente do projeto clonado. Confira os dois antes de um deploy.
- A saída do comando de estado contém um endereço temporário de login. Nunca cole essa saída no chat.
- O binário do yt-dlp pode ser grande demais para certos guardas de terminal. Importe o arquivo como zipapp em Python quando isto acontecer.
- Uma busca por título devolve várias versões do mesmo som. Ela não serve como estação.
- A lista de rádio do YouTube Music com prefixo `RDAMVM` falha com “tipo de lista não visível”. Use a lista comum com prefixo `RD`.
- Salvar o índice da fila antes do início da faixa faz pular músicas. Leia o índice do token em `PlaybackStarted`.

## Matriz de erros

| Erro | Causa | Ação |
|---|---|---|
| Skill abre, entende o pedido, mas não toca | Pré-requisito faltando | Confira a lista de pré-requisitos acima |
| `Invalid Directive` no aparelho | Audio Player não declarado | Ative a interface e rode o build |
| Pedido vai para outro serviço | Nome de chamada curto | Use duas palavras |
| Nenhuma mensagem no aplicativo | Falta fala na resposta | Inclua uma frase com o título |
| Stream responde 403 | URL limitada da API interna | Use yt-dlp no relay |
| Stream responde 401 | Token divergente | Alinhe `YTM_TOKEN` |
| Sem áudio após um minuto | Arquivo truncado | Confira o tamanho total baixado |
| Busca vazia | Chave de API ausente | Preencha `YOUTUBE_API_KEY` |
| Relay morre após reinício | Processo temporário | Transforme em serviço do sistema |
| Estação para no fim da lista | Renovação falhou ou `station.py` ausente | Teste o endpoint `/station` no relay |
| Estação repete a faixa | Lista com poucas variações | Peça outra música como semente |

## Checklist final

- [ ] Todos os pré-requisitos da lista acima confirmados.
- [ ] Deploy e modelo com estado de sucesso.
- [ ] Audio Player presente no manifesto.
- [ ] Nome de chamada com duas palavras.
- [ ] Fala curta junto com o diretivo de áudio.
- [ ] Stream com 206 em `bytes=0-` e em offset médio.
- [ ] Nenhum segredo no repositório.
- [ ] Teste no Echo Pop registrado.
- [ ] Outros aparelhos marcados como não testados.
- [ ] Endpoint `/station` devolve cinquenta faixas.
- [ ] Índice da fila avançado no início da faixa.
