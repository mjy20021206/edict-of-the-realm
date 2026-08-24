const animate = require("tailwindcss-animate");

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // san14 色板：深棕墨底 + 金描边 + 米黄正文 + 朱红强调
        // 嵌套对象 -> bg-san14-gold / bg-san14-gold-bright 等
        san14: {
          // 基础底色（由深到浅）
          ink: '#0d0907',        // 最深墨色，背景最底层
          bg: '#1a1410',         // 主背景
          panel: '#241b14',      // 面板底
          panel2: '#2e2319',     // 面板亮一档（层次/悬浮）
          panel3: '#3a2d20',     // 面板再亮（卡片/激活态）
          // 金色系（描边/标题/强调）
          gold: {
            DEFAULT: '#c9a951',  // 主金
            bright: '#e8cd80',   // 亮金（hover/高亮/光晕）
            deep: '#9a7e3c',     // 深金（边框暗部/阴影）
            dim: '#6f5a2c',      // 暗金（次要边框）
          },
          // 朱红系（强调/危险/君主色）
          accent: {
            DEFAULT: '#a0322a',  // 主朱红
            bright: '#c84432',   // 亮朱红
            deep: '#7a221c',     // 深朱红
          },
          // 文字
          text: {
            DEFAULT: '#d4c4a8',  // 主文字（米黄）
            dim: '#9a8a6e',      // 次要文字
            faint: '#6a5d48',    // 最暗文字/占位
          },
          // 边框
          border: '#8b6f3a',     // 主边框（保留扁平 key 供旧代码用）
          // 点缀色
          jade: '#5a8a6a',       // 玉绿（友好/成功/在野）
          bronze: '#7a5a2a',     // 青铜（次要装饰）
          ink2: '#15100c',       // 次级墨色
        },
        // shadcn 主题色（hsl 变量，组件用 bg-background/text-foreground 等）
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        song: ['"Noto Serif SC"', '"STSong"', '"宋体"', 'serif'],
        kai: ['"KaiTi"', '"STKaiti"', '"楷体"', 'serif'],
      },
      boxShadow: {
        // 面板：内高光 + 外投影，营造浮雕感
        panel: 'inset 0 1px 0 0 rgba(232,205,128,0.08), inset 0 0 0 1px rgba(0,0,0,0.4), 0 4px 12px rgba(0,0,0,0.5)',
        // 金色光晕（hover/激活）
        gold: '0 0 0 1px rgba(201,169,81,0.4), 0 0 12px rgba(201,169,81,0.25)',
        // 朱红光晕
        accent: '0 0 0 1px rgba(200,68,50,0.4), 0 0 12px rgba(200,68,50,0.25)',
        // 牌匾（强浮雕）
        plaque: 'inset 0 1px 0 0 rgba(232,205,128,0.25), inset 0 -2px 4px rgba(0,0,0,0.6), 0 2px 6px rgba(0,0,0,0.6)',
        // 内陷（凹陷输入框/槽位）
        inset: 'inset 0 2px 4px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(0,0,0,0.3)',
      },
      backgroundImage: {
        // 金色渐变（牌匾/按钮）
        'gold-grad': 'linear-gradient(180deg, #e8cd80 0%, #c9a951 45%, #9a7e3c 100%)',
        // 朱红渐变
        'accent-grad': 'linear-gradient(180deg, #c84432 0%, #a0322a 50%, #7a221c 100%)',
        // 面板渐变（顶部稍亮，底部暗）
        'panel-grad': 'linear-gradient(180deg, #2e2319 0%, #241b14 100%)',
      },
      keyframes: {
        shimmer: {
          '0%, 100%': { opacity: '0.5' },
          '50%': { opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        glow: {
          '0%, 100%': { filter: 'drop-shadow(0 0 2px rgba(201,169,81,0.4))' },
          '50%': { filter: 'drop-shadow(0 0 6px rgba(201,169,81,0.7))' },
        },
      },
      animation: {
        shimmer: 'shimmer 3s ease-in-out infinite',
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        glow: 'glow 2.5s ease-in-out infinite',
      },
    },
  },
  plugins: [animate],
}
