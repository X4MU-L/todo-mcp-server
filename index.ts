#!/usr/bin/env node
// ============================================
// 🎓 MCP TODO SERVER - With Persistence!
// ============================================
//
// This version saves todos to a file so they persist
// between sessions. It also returns structured JSON
// for better AI understanding.
// --------------------------------------------
// 📦 STEP 1: Import the MCP SDK + File System
// --------------------------------------------
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "fs";
import path from "path";
// --------------------------------------------
// 📝 STEP 2: Setup persistence
// --------------------------------------------
interface Todo {
  id: number;
  text: string;
  done: boolean;
  createdAt: string;
}
interface TodoData {
  todos: Todo[];
  nextId: number;
}
// Where to save the todos file (same folder as the script)
const DATA_FILE = path.join(
  path.dirname(new URL(import.meta.url).pathname),
  "todos.json"
);
// Load todos from file (or start fresh if no file exists)
function loadTodos(): TodoData {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, "utf-8");
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error loading todos:", error);
  }
  return { todos: [], nextId: 1 };
}
// Save todos to file
function saveTodos(data: TodoData): void {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  } catch (error) {
    console.error("Error saving todos:", error);
  }
}
// Load existing data on startup
let todoData = loadTodos();
// --------------------------------------------
// 🏠 STEP 3: Create the MCP Server
// --------------------------------------------
const server = new Server(
  {
    name: "Todo List",
    version: "2.0.0", // Version bump for persistence!
  },
  {
    capabilities: {
      tools: {},
    },
  }
);
// --------------------------------------------
// 🔧 STEP 4: Define our TOOLS
// --------------------------------------------
const tools = [
  {
    name: "add_todo",
    description:
      "Add a new todo item to the list. Returns the created todo with its ID.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "The todo text - what needs to be done",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "list_todos",
    description:
      "Get all todo items as a structured list with IDs, text, completion status, and creation dates.",
    inputSchema: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          enum: ["all", "pending", "completed"],
          description:
            "Filter todos: 'all' (default), 'pending' (not done), or 'completed' (done)",
        },
      },
      required: [],
    },
  },
  {
    name: "complete_todo",
    description: "Mark a todo item as done/completed by its ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "number",
          description: "The ID number of the todo to mark as done",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "delete_todo",
    description: "Remove a todo item from the list by its ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "number",
          description: "The ID number of the todo to delete",
        },
      },
      required: ["id"],
    },
  },
];
// --------------------------------------------
// 📋 STEP 5: Tell the AI what tools exist
// --------------------------------------------
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});
// --------------------------------------------
// ⚡ STEP 6: Handle tool calls with JSON responses
// --------------------------------------------
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  switch (name) {
    case "add_todo": {
      const text = (args as { text: string }).text;

      const newTodo: Todo = {
        id: todoData.nextId++,
        text: text,
        done: false,
        createdAt: new Date().toISOString(),
      };

      todoData.todos.push(newTodo);
      saveTodos(todoData); // 💾 Persist to file!

      // Return structured JSON response
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: "Todo added successfully",
                todo: newTodo,
                totalTodos: todoData.todos.length,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case "list_todos": {
      const filter = (args as { filter?: string }).filter || "all";

      let filteredTodos = todoData.todos;
      if (filter === "pending") {
        filteredTodos = todoData.todos.filter((t) => !t.done);
      } else if (filter === "completed") {
        filteredTodos = todoData.todos.filter((t) => t.done);
      }

      // Return structured JSON response
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                filter: filter,
                count: filteredTodos.length,
                totalCount: todoData.todos.length,
                pendingCount: todoData.todos.filter((t) => !t.done).length,
                completedCount: todoData.todos.filter((t) => t.done).length,
                todos: filteredTodos,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case "complete_todo": {
      const id = (args as { id: number }).id;
      const todo = todoData.todos.find((t) => t.id === id);

      if (!todo) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  error: `Todo with ID ${id} not found`,
                  availableIds: todoData.todos.map((t) => t.id),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      todo.done = true;
      saveTodos(todoData); // 💾 Persist to file!

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: "Todo marked as completed",
                todo: todo,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case "delete_todo": {
      const id = (args as { id: number }).id;
      const index = todoData.todos.findIndex((t) => t.id === id);

      if (index === -1) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  error: `Todo with ID ${id} not found`,
                  availableIds: todoData.todos.map((t) => t.id),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const deleted = todoData.todos.splice(index, 1)[0];
      saveTodos(todoData); // 💾 Persist to file!

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: "Todo deleted",
                deletedTodo: deleted,
                remainingCount: todoData.todos.length,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});
// --------------------------------------------
// 🚀 STEP 7: Start the server!
// --------------------------------------------
async function runServer() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 Todo MCP Server v2.0 running with persistence!");
  console.error(`📁 Data file: ${DATA_FILE}`);
}
runServer().catch(console.error);
