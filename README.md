# TCP Simulator

Simulador interativo do protocolo TCP, feito como objeto de aprendizagem para a disciplina de Redes de Computadores (Trabalho de Conclusão de Curso, Bacharelado em Sistemas de Informação, IFNMG – Campus Januária).

**Acesse:** https://tkmaia7.github.io/tcp-simulator/

O aluno abre uma conexão TCP com um colega (ou com um parceiro virtual), troca mensagens e acompanha, passo a passo, os estados da conexão, os números de sequência e de confirmação e o cabeçalho de cada segmento. No **Laboratório do Caos**, pode pausar o tempo e corromper, duplicar, excluir ou reordenar pacotes para ver como o TCP se recupera.

## Funcionalidades

- **Handshake de três vias e encerramento** com todos os estados (SYN_SENT, SYN_RCVD, ESTABLISHED, FIN_WAIT_1/2, CLOSE_WAIT, LAST_ACK, CLOSING, TIME_WAIT), incluindo abertura e encerramento simultâneos.
- **Números de sequência e confirmação** contados em bytes (UTF-8), com número inicial sorteado a cada conexão.
- **Inspetor de pacotes:** portas, SEQ, ACK, tamanho, flags e carga útil do último segmento.
- **Histórico de eventos:** cada segmento enviado e recebido e cada mudança de estado, com o tempo decorrido.
- **Estado real do parceiro:** o selo do outro lado mostra o estado que ele informou. Passar o mouse sobre um estado mostra o que ele significa.
- **Laboratório do Caos:** rajadas de 3, 5 ou 10 segmentos; buffer de segmentos fora de ordem; ACK cumulativo e ACK duplicado; retransmissão por tempo esgotado, com temporizador único.
- **Modo solo:** um parceiro virtual responde com a mesma lógica de um colega, sem precisar de servidor.
- **Guia de uso** dentro do sistema (botão "?") e **tema claro** opcional.

## Simplificações em relação ao TCP real

O simulador prioriza a visualização. Estas diferenças são intencionais:

| Mecanismo | No simulador | No TCP (RFC 9293) |
| --- | --- | --- |
| Transporte | Os segmentos são mensagens JSON trocadas pela aplicação, sobre WebSocket | Segmentos IP reais |
| Estado LISTEN | Não aparece separado: um lado em CLOSED já aceita um SYN | Estado próprio do lado passivo |
| TIME_WAIT | 2 segundos | 2×MSL (até alguns minutos) |
| Confirmação de dados no modo normal | O receptor não envia ACK para cada mensagem | Todo dado é confirmado |
| Tamanho no Laboratório | Cada segmento representa 100 bytes | Tamanho real dos dados |
| Tempo limite de retransmissão | Fixo (10 s de simulação); desiste após 3 tentativas | Calculado a partir do tempo de ida e volta |
| Checksum | Marcação "corrompido" no pacote | Soma de verificação calculada |
| Controle de fluxo e de congestionamento | Fora do escopo desta versão | Janela de recepção e janela de congestionamento |

## Como rodar localmente

Requisitos: [uv](https://docs.astral.sh/uv/) e Python 3.12 ou superior.

```bash
git clone https://github.com/TkMaia7/tcp-simulator.git
cd tcp-simulator

# Terminal 1: servidor de salas (ws://localhost:8000)
uv run server.py

# Terminal 2: site
python3 -m http.server 5500
```

Abra http://localhost:5500 em duas janelas (uma normal e uma anônima) para simular dois alunos. Aberto em `localhost`, o site usa o servidor local; publicado, usa o servidor do Render. O modo solo funciona mesmo sem o servidor.

Se aparecer "A porta 8000 já está em uso", outro servidor ainda está rodando: pare-o com Ctrl+C no terminal dele ou rode `fuser -k 8000/tcp`.

## Estrutura

| Arquivo | Responsabilidade |
| --- | --- |
| `server.py` | Servidor de salas: cria e lista salas (até 2 alunos) e repassa as mensagens entre os dois. Não interpreta a simulação. |
| `index.html` | Telas: lobby, simulador, Laboratório do Caos, avisos e guia de uso. |
| `js/util.js` | Funções de apoio e ícones SVG. |
| `js/tema.js` | Tema escuro (padrão) e claro. |
| `js/tcp.js` | `ExtremidadeTcp`: máquina de estados e numeração de um lado da conexão. |
| `js/protocolo-laboratorio.js` | `EmissorCaos` e `ReceptorCaos`: ACK cumulativo, buffer e retransmissão do laboratório. |
| `js/simulador.js` | Lobby, sala e tela principal (inspetor, histórico, chat, selos de estado). |
| `js/laboratorio.js` | Animação, pausa e edição de pacotes do Laboratório do Caos. |
| `js/rede.js` | Conexão com o servidor (com reconexão automática) e canal até o parceiro. |
| `js/parceiro-virtual.js` | Parceiro do modo solo, com a mesma `ExtremidadeTcp` e o mesmo `ReceptorCaos`. |
| `js/main.js` | Liga os botões às funções e inicia o sistema. |
| `css/` | Estilos; todas as cores vêm de variáveis em `global.css`. |

### Mensagens trocadas

| Mensagem | Quem envia | Conteúdo |
| --- | --- | --- |
| `CREATE_ROOM`, `JOIN_ROOM` | Aluno → servidor | Nome e senha da sala |
| `ROOM_LIST`, `ROOM_ACCEPTED`, `ERROR` | Servidor → aluno | Lista de salas, entrada aceita (HOST ou GUEST), erro |
| `PEER_JOINED`, `PEER_LEFT` | Servidor → aluno | O parceiro entrou ou saiu |
| `SYN`, `SYN-ACK`, `ACK`, `DATA`, `FIN` | Aluno → parceiro | Segmento TCP: `tcp_seq`, `tcp_ack`, `tcp_sport`, `tcp_dport`, `payload` |
| `PORT_INFO`, `STATE_INFO` | Aluno → parceiro | Porta de origem e estado atual |
| `CHAOS_SYNC`, `CHAOS_SPAWN`, `CHAOS_PAUSE`, `CHAOS_EDIT`, `CHAOS_BUFFER_SYNC` | Aluno → parceiro | Abrir/fechar o laboratório, pacote lançado, pausa, edição e conteúdo do buffer |

## Publicação

- **Site:** GitHub Pages, a partir do ramo `deploy-render`.
- **Servidor:** Render (plano gratuito), a partir do ramo `main`, em `wss://tcp-simulator.onrender.com/ws`. Sem uso, o serviço desliga e leva até cerca de 1 minuto para religar; o site avisa e reconecta sozinho.

## Licença

[Creative Commons Atribuição-NãoComercial 4.0 Internacional](LICENSE).
