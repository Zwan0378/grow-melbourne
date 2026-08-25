# Ascend

FIT5120 — S2 TP38 · Iteration 1

Vite + React 19 + TypeScript 前端项目骨架。

## 环境要求

- Node.js >= 20（推荐 22 LTS）
- npm >= 10

检查版本：

```bash
node -v
npm -v
```

## 本地启动

```bash
npm install     # 第一次拉代码后必须先跑
npm run dev     # 开发服务器，默认 http://localhost:5173
```

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动开发服务器（热更新） |
| `npm run build` | 类型检查 + 生产构建，输出到 `dist/` |
| `npm run preview` | 本地预览生产构建结果 |
| `npm run lint` | 运行 oxlint 代码检查 |

## 目录结构

```
Ascend/
├── public/            # 静态资源，构建时原样拷贝
├── src/
│   ├── assets/        # 组件里 import 的图片等资源
│   ├── App.tsx        # 根组件
│   ├── App.css        # 根组件样式
│   ├── main.tsx       # 应用入口，挂载到 index.html 的 #root
│   └── index.css      # 全局样式
├── index.html         # HTML 模板
├── vite.config.ts     # Vite 配置
└── tsconfig*.json     # TypeScript 配置
```

## 团队协作约定

- `main` 分支保持可运行，不直接往 `main` 提交。
- 新功能开分支：`feature/<简短描述>`，例如 `feature/landing-page`。
- 提交信息用祈使句，例如 `add hero section`、`fix nav overflow`。
- 提 Pull Request 合并回 `main`，至少一名队友 review。

```bash
git checkout -b feature/my-feature
git add .
git commit -m "add my feature"
git push -u origin feature/my-feature
```

## 注意

- `node_modules/` 和 `dist/` 已在 `.gitignore` 中，不要提交。
- 每个人 clone 之后都要自己跑一次 `npm install`（依赖里有跟操作系统相关的二进制文件，不能靠别人提交上来）。
