# 从军师助手理解 Agent 工具调用

军师是负责查资料和提出建议的办公室，不是直接掌兵的将军。

1. `LangGraph` 负责流程图：计划、查资料、组织答复。
2. `LangChain Tool` 是可用工具清单：读状态、查记忆、查世界书、预演军令。
3. `Zod` 是工具申请表的格式校验：城市名、动作类型等必须符合 schema。
4. “开发洛阳”只能变成绑定 revision 的提案；玩家确认后，Domain Command、CAS 和 Save ACK 才能改钱粮。

当前军师请求模型输出 `json_object` 作为规划，再由应用验证执行。供应商原生 Function Calling 则会返回 `tool_calls`，应用执行后以 `tool` 消息回填并循环。当前项目没有把后者完整做完，因此应如实表述为“LangGraph 编排、LangChain 工具、结构化 JSON 规划与受控提案”。

模型超时时切换本地规则计划；保存失败只重试同一 CommitRecord，不重调模型，避免重复扣资源。
