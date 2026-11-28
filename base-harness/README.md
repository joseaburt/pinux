# BaseHarness

Este es un agentes tipo framework. Todo lo concreto se desarrolla en otros paquetes que se integran con este. Tener el foco puesto en framework architectures.

Este modulo es el core de lo que vendra despues en otros modulos que dependeran de este modulo. Esos modulos seran:

- RAG
- Knowladge Base
- Brains
- Otras aplicaciones enterpriceses como: CRM de ventas, Fabricas de contenido, Company Brains, Chats multicanales, Gestion de proyectos, Apps Builder, Web Apps Builders, etc.

Todas estas deberan depender (tener como corazon este modulo) casi como esta disenado la "spring framework architecture". Es su filosofia de diseno https://docs.spring.io/spring-framework/docs/3.0.x/spring-framework-reference/html/overview.html.

La idea es dejar un agente harness super preparado y resolutivo listo para ser usado.

## Requerimientos de diseno

- Debemos idear nuestra propia filosofia y darle nombre a cada cosa, esto es fundamental. Nuestra propia filosofia y terminios y conceptos a como hacen los frameworks.
- La idea es crear paquetes de npm.
- Vamos a programar con el paradigma "Object-Oriented Programming".
- Tomar en cuenta que se debe disenar teniendo en cuenta que todo esto se usara para un frontend mediante un `SDK propio` de este paquete, `CLI`, o mediante `API RESTFull`. Asi que la arquitectura `Ports & Adapters / Hexagonal` usando `OOP` y `Design Patterns` es crucial.
- No podemos dar por bueno nada de lo que aqui se desarrolle sin haber creado evaluaciones de todo lo que no se pueda probar con un test determinista.
- Aplicar testing: unit, integration, e2e y covertura. Aplicar tecnicas para evitar regresiones.

---

## Accounts

La funcionalidad de este modulo es rotar cuentas, o sea si una se queda sin limite, usar otra disponible. Debemos ser capaces de reutilizar una subscripcion de claude o codex.

### API publica del modulo

Tiene su propia API publica:

- Agregar cuenta
- Eliminar cuenta
- Obtener Usage
- Obtener y establecer uso en tokens (cuanto uso (entrada y salida) por modelo) un diccionario.

Se espera que si durante una session una cuenta se queda sin limite automaticamente se debe cambiar a la siguiente cuenta disponible con uso disponible.

### Agent kanban

Ya hemos hecho algo similar en `agent-kanban` repo. Ver las imagenes:

- [accounts-agent-kanban-01](./accounts-agent-kanban-01)
- [accounts-agent-kanban-02](./accounts-agent-kanban-02)
- [accounts-agent-kanban-03](./accounts-agent-kanban-03)

Vamos a hacer casi lo mismo pero de forma mas estructurada y disenada, con arquitectura.

### API keys

Gracias al diseno modular se podra hacer plugin tambien no solo de subscripciones, sino tambien de claude via API Key, en tal caso usar `Claude Agent SDK`. Tambien haremos uso del `deep_agent` de langchain para permitir el uso de cualquier proveedor de modelos, como openrouter.

**Importante**: La instalacion de estas librerias se deben hacer de forma dinamica, como hace typeorm cuando se quiere usar mysql sin haber instalado mysql2. O sea, pedira instalar lo que se necesite bajo demanda. Tambien pensar en que todo esto es para un frontend, asi que cuidado con los fallos por dependecias de este tipo no resultas. Debemos pensar en algo dinamico sin que el usuario tenga que hacer nada, ni meterse a instalar estas librerias.

Pero dejemos esto para versiones futuras.

## Model

La idea con este modulo que dada una tarea se use un modelo u otro para reducir los gastos innecesarios segun la tareas. Pero tambien el usuario sera quien tenga la ultima palabra.

Debemos pensar en esta funcionalidad.

## Memory

Este modulo es sumamente fundamental.

- Short-Term Memory
- Long-Term Memory
- Working Memory
- Semantic Memory
- Episodic Memory
- Procedural Memory

Tomar en cuenta que vamos a trabajar en una maquina local o una maquina dedicada en la nube.

Consideremos el `LLM Wiki` propuesto por Andrej Karpathy. Obviamente no usaremos (Obsidian).

Considerar [RAG-vs-OKF](./RAG-vs-OKF.png)

### Scopes

Quiero que definamos el escope de memoria. Quizas por temas de seguridad definir una "VM virtual" que no es una maquina, sino que es un directorio que representa el "universo" donde el agente puede operar, todo fuera de eso es otro universo que el agente no conoce ni puede acceder. Con esto tambien podemos definir niveles de acceso dentro de ese universo, como: global, o un subdirectorio. Obviamente la capacidad de difinir todo el `~` root como ese universo si el usuario asi lo prefiere.

### Agent Kanban

En `agent kanban` ya usamos las sessiones de claude code de manera estructurada, manteniendo las sessiones completas y considerando temas de costos y cache para evitar costos elevados. Ver el directorio `.agent-kanban` del repo `agent-kanban`.

## Skills

Debemos tener una API para gestionar skills, estandarizar esta parte.

## Agents

En caso de usar claude subscriptions o codex, estos agentes ya pueden crear subagentes, pero en caso de usar API keys debemos tener una API para crear agentes.

## Self-Improvement (Recursive)

Quiero que gracias a la memoria se vaya aprendiendo y mejorando conforme va aprendiendo. Es necesario analizar tecnicas, estrategias, tacticas, disenos y arquitecvturas estandares para implementar esto.

## MCPs

Tambien debemos poder gestionar las integraciones como servidores MCPs.

## Integraciones

De momento integraciones como con vercel, github, instagram, meta, linkedin, etc. Todo esto debe hacerse de forma estandar y haciendo uso de skills para que un agente o lo haga o guie al usuario a lograr esa integracion y luego que los agentes sepan que existen y las usen.

## Sandboxes - Scopes



El base harness tiene un diseno solido y generico que utiliza principios de inversion de dependencias para tener un diseno "Ports and Adapters"/Hexagonal, de tal forma que nos permita hacer plug in y plug out.