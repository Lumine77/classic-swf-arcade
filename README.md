# Classic SWF Arcade · 经典 Flash 小游戏 1:1 原生 HTML5 复现大厅

将 **61 款经典 Flash SWF 小游戏**（含原 Google Drive 网盘 **29 款** + `flash.homes` 精选扩充 **32 款**）反编译、去壳解包、提取本地音效与预览资源后，**100% 原生移植为 HTML5 / Canvas / ES Modules** 的复古小游戏大厅。

- 无需 Flash 插件、无需 Ruffle 运行时、零外部热链依赖，所有资源均在本地加载
- 统一无紫色 UI 外壳、支持按键说明弹窗、音效开关、经典/爽玩模式切换及全屏游玩
- 已通过全量资源完整性校验与浏览器实机零报错 QA 验收（`61 / 61 PLAYABLE`）

---

## 快速启动

### 方式一：内置 Node 静态服务器（推荐）

要求 Node.js >= 18：

```bash
npm start
# 或直接运行
node server.mjs
```

启动后在浏览器访问：`http://127.0.0.1:5173`（也可通过环境变量 `PORT=8080 node server.mjs` 自定义端口）。

### 方式二：任意静态服务器 / GitHub Pages

本项目为纯前端静态站点，已内置 `.nojekyll`，可直接部署至 GitHub Pages 或使用任意静态文件服务器托管（因使用 ES Modules，请勿直接用 `file://` 双击打开 `index.html`）。

---

## 项目目录结构

```text
classic-swf-arcade/
├── index.html          # 游戏大厅主入口（系列筛选、搜索、状态统计）
├── server.mjs          # 轻量本地静态资源服务器（支持 favicon 与缓存头）
├── package.json        # 项目元信息与启动脚本
├── .nojekyll           # GitHub Pages 静态托管标记
├── .gitignore          # Git 忽略规则
├── css/
│   ├── arcade.css      # 大厅界面样式
│   └── game_shell.css  # 统一游戏启动器外壳与弹窗样式
├── js/
│   ├── catalog.js      # 全部 61 款游戏的目录元数据与系列配置
│   ├── hub.js          # 大厅渲染、搜索与筛选逻辑
│   └── arcade_shell.js # 共享 SoundBank 音频引擎、循环与工具函数
├── games/              # 61 款原生 HTML5 游戏（按系列或 slug 分目录）
│   └── <slug>/
│       ├── launcher.html
│       ├── engine.js
│       ├── assets/
│       └── data/
└── tools/              # 各批次 SWF 资源与音频提取脚本（Python）
```

---

## 全部 61 款游戏收录清单

### 第一部分：Google Drive 原版网盘收录（29 款，Batch 1–7）

#### Batch 1 · 僵尸危机系列（Boxhead，6 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 1 | 僵尸危机 5 | Boxhead: The Rooms | 1P | `games/boxhead/launcher.html?ver=5` |
| 2 | 僵尸危机 4 | Boxhead: More Rooms | 1P | `games/boxhead/launcher.html?ver=4` |
| 3 | 僵尸危机 3 | Boxhead: 2Play Rooms | 1P / 2P | `games/boxhead/launcher.html?ver=3` |
| 4 | 僵尸危机 6 | Boxhead: The Nightmare (Bambo & Binny) | 1P | `games/boxhead/launcher.html?ver=6` |
| 5 | 僵尸危机圣诞版 | Boxhead: The Nightmare (X-MAS v2.2) | 1P | `games/boxhead/launcher.html?ver=xmas` |
| 6 | 僵尸危机 7 | Boxhead: The Nightmare (Biever & Baby v3.94) | 1P | `games/boxhead/launcher.html?ver=7` |

#### Batch 2 · 森林冰火人（Fireboy & Watergirl，4 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 7 | 森林冰火人 1 | Fireboy & Watergirl: Forest Temple | 1P / 2P | `games/fireboy/launcher.html?ver=1` |
| 8 | 森林冰火人 2 | Fireboy & Watergirl: Light Temple | 1P / 2P | `games/fireboy/launcher.html?ver=2` |
| 9 | 森林冰火人 3 | Fireboy & Watergirl: Forest Temple III (7k7k CN) | 1P / 2P | `games/fireboy/launcher.html?ver=3` |
| 10 | 森林冰火人 4 | Fireboy & Watergirl: Crystal Temple | 1P / 2P | `games/fireboy/launcher.html?ver=4` |

#### Batch 3 · 混乱大枪战（Gun Mayhem，3 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 11 | 混乱大枪战 | Gun Mayhem | 1P–4P | `games/gunmayhem/launcher.html?ver=1` |
| 12 | 混乱大枪战 2 | Gun Mayhem 2: More Mayhem | 1P–4P | `games/gunmayhem/launcher.html?ver=2` |
| 13 | 混乱大枪战新版 | Gun Mayhem Redux (混乱枪战之生死决斗 v1.01) | 1P–4P | `games/gunmayhem/launcher.html?ver=redux` |

#### Batch 4 · 狂扁小豆豆（Dad 'n Me，2 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 14 | 狂扁小豆豆 | Dad 'n Me | 1P | `games/dadnme/launcher.html?ver=standard` |
| 15 | 狂扁小豆豆无敌版 | Dad 'n Me (Invincible Edition) | 1P | `games/dadnme/launcher.html?ver=god` |

#### Batch 5 · 疯狂小人战斗（Chaos Faction，2 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 16 | 疯狂小人战斗 | The Fight for Glorton | 1P / 2P | `games/chaosfaction/launcher.html?ver=1` |
| 17 | 疯狂小人战斗 2 | Chaos Faction 2 | 1P–6P (Local 2P + AI) | `games/chaosfaction/launcher.html?ver=2` |

#### Batch 6 · 轰炸机战争（Bomber at War，2 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 18 | 轰炸机战争 | Bomber at War | 1P | `games/bomber/launcher.html?ver=1` |
| 19 | 轰炸机战争 2 | Bomber at War 2 | 1P | `games/bomber/launcher.html?ver=2` |

#### Batch 7 · 经典单作（10 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 20 | 二战前线 2 | Commando 2 | 1P | `games/commando2/launcher.html?v=2` |
| 21 | 泡泡堂 | Bomb It 6 / Q版泡泡堂 | 1P / 2P | `games/bnb/launcher.html?v=1` |
| 22 | 泡泡坦克 3 | Bubble Tanks 3 | 1P | `games/bubbletanks3/launcher.html?v=2` |
| 23 | 坦克战队 | Minions (Tank Squad v1.14e) | 1P | `games/tanksquad/launcher.html?v=2` |
| 24 | 火柴人领军守城 | Territory War (Afro Ninja) | 1P / 2P | `games/stickcastle/launcher.html?v=2` |
| 25 | 士兵突袭 | Commando Rush (Miniclip) | 1P | `games/soldierassault/launcher.html?v=2` |
| 26 | 兔子旗飘扬 2 | Bunny Flags 2 | 1P | `games/bunnyflags2/launcher.html?v=1` |
| 27 | 蓝色药水 3 第二部 | Test Subject Arena II (Nitrome) | 1P–4P | `games/bluepotion3/launcher.html?v=1` |
| 28 | 企鹅弹射 | Crazy Penguin Catapult (Digital Chocolate) | 1P | `games/penguin/launcher.html?v=1` |
| 29 | 止 | Zhi: One Piece vs Naruto (止·海贼vs火影) | 1P / 2P | `games/zhi/launcher.html?v=1` |

---

### 第二部分：`flash.homes` 扩展经典（32 款，Batch 8–11）

#### Batch 8 · 动作格斗（8 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 30 | 闪客快打 2 | Crazy Flasher 2 (Andy Law) | 1P | `games/crazy_flasher2/launcher.html?v=1` |
| 31 | 闪客快打 3 | Crazy Flasher 3 (Andy Law) | 1P | `games/crazy_flasher3/launcher.html?v=1` |
| 32 | 电人 2 | Electricman 2: The Tournament of Voltagen | 1P | `games/electricman2/launcher.html?v=1` |
| 33 | 拳皇 WING v1.3 | KOF Wing v1.3 (Flashwing 闪翼) | 1P / 2P | `games/kof_wing/launcher.html?v=1` |
| 34 | 死神 VS 火影 1.7 | Bleach vs Naruto v1.7 (5DPLAY) | 1P / 2P | `games/bvn/launcher.html?v=1` |
| 35 | 双刃战士 | Double Edged (Nitrome 2009) | 1P / 2P | `games/double_edged/launcher.html?v=1` |
| 36 | 火柴人打羽毛球 2 | Stick Badminton 2 (EffingGames) | 1P / 2P | `games/stick_badminton/launcher.html?v=1` |
| 37 | 造梦西游 2 | Dream Journey II (十殿阎罗篇) | 1P | `games/dream_journey2/launcher.html?v=1` |

#### Batch 9 · 射击闯关（8 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 38 | 战火英雄 | Strike Force Heroes | 1P | `games/strike_force/launcher.html?v=1` |
| 39 | 魂斗罗双打 | Contra Flash Edition | 1P / 2P | `games/contra_flash/launcher.html?v=1` |
| 40 | 合金弹头 | Metal Slug / Commando Flash | 1P | `games/metal_slug_fl/launcher.html?v=1` |
| 41 | 雷电战机 | Raiden Flash Vertical Shmup | 1P | `games/raiden_flash/launcher.html?v=1` |
| 42 | 全金属坦克大战 | Shining Metal Defender | 1P | `games/tank_battle/launcher.html?v=1` |
| 43 | 火柴人狙击战 4 | Stick Squad 4 (Brutal Studio) | 1P | `games/stick_sniper/launcher.html?v=1` |
| 44 | 超级玛丽经典版 | Super Mario Flash Classic | 1P | `games/mario_classic/launcher.html?v=1` |
| 45 | 恐龙快打 | Cadillacs and Dinosaurs Flash | 1P / 2P | `games/dino_cadillac/launcher.html?v=1` |

#### Batch 10 · 塔防策略（8 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 46 | 皇家守卫军 | Kingdom Rush (Ironhide) | 1P | `games/kingdom_rush/launcher.html?v=1` |
| 47 | 气球塔防 4 | Bloons TD 4 (Ninja Kiwi) | 1P | `games/bloons_td4/launcher.html?v=1` |
| 48 | 战争进化史 2 | Age of War 2 | 1P | `games/age_of_war2/launcher.html?v=1` |
| 49 | 火柴人战争 | Stick War (Order Empire) | 1P | `games/stick_war/launcher.html?v=1` |
| 50 | 保卫萝卜 | Carrot Fantasy (保卫萝卜) | 1P | `games/carrot_td/launcher.html?v=1` |
| 51 | 植物大战僵尸 | Plants vs. Zombies Flash | 1P | `games/pvz_flash/launcher.html?v=1` |
| 52 | 宝石防御 | GemCraft / Gem Defense | 1P | `games/gem_defense/launcher.html?v=1` |
| 53 | 守卫城堡 | Defend Your Castle | 1P | `games/castle_defend/launcher.html?v=1` |

#### Batch 11 · 魔塔街机（8 款）
| # | 游戏名称 | 英文原名 | 人数 | 入口路径 |
| :-: | :--- | :--- | :-: | :--- |
| 54 | 魔塔 (经典版) | Magic Tower (胖老鼠工作室) | 1P | `games/magic_tower/launcher.html?v=1` |
| 55 | 黄金矿工双人版 | Gold Miner 2-Player Edition | 1P / 2P | `games/gold_miner2p/launcher.html?v=1` |
| 56 | 经典涂鸦跳跃 | Doodle Jump v2.4 Flash | 1P | `games/doodle_jump/launcher.html?v=1` |
| 57 | 大鱼吃小鱼 | Feeding Frenzy / Big Fish | 1P | `games/big_fish/launcher.html?v=1` |
| 58 | 是男人就下 100 层 | NS-SHAFT (Down 100 Floors) | 1P | `games/down100/launcher.html?v=1` |
| 59 | 经典祖玛 | Zuma Classic Flash | 1P | `games/zuma_classic/launcher.html?v=1` |
| 60 | 世界上最难的游戏 2 | The World's Hardest Game 2 | 1P | `games/hardest_game2/launcher.html?v=1` |
| 61 | 老爸儿子齐越狱 | Money Movers (MeowBeast) | 1P / 2P | `games/money_movers/launcher.html?v=1` |

---

## 致谢与说明

原版 SWF 文件及创意版权归各原作团队与作者所有。本项目仅用于个人怀旧保存、技术研究与原生 HTML5 复现展示。
