"""VLM 模型：场景理解与空间推理

支持 OpenAI GPT-4V / 千问 Qwen-VL / Claude Vision 三种后端。
"""

import json
import logging
from typing import Optional

from app.core.config import settings
from app.models.base import BaseModel

logger = logging.getLogger(__name__)


class VLMModel(BaseModel):
    """视觉语言模型，用于理解用户指令并推理空间关系"""

    def __init__(self):
        self._client = None

    def load(self):
        """初始化 API 客户端（非本地模型，无需 GPU）"""
        provider = settings.vlm_provider
        if provider == "openai":
            from openai import OpenAI
            kwargs = {"api_key": settings.openai_api_key}
            if settings.openai_base_url:
                kwargs["base_url"] = settings.openai_base_url
            self._client = OpenAI(**kwargs)
        elif provider == "qwen":
            from openai import OpenAI as QwenClient
            self._client = QwenClient(
                api_key=settings.qwen_api_key,
                base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
            )
        elif provider == "claude":
            from anthropic import Anthropic
            self._client = Anthropic(api_key=settings.claude_api_key)
        else:
            raise ValueError(f"Unsupported VLM provider: {provider}")
        logger.info(f"VLM client initialized: {provider}")

    @property
    def client(self):
        if self._client is None:
            self.load()
        return self._client

    def analyze_scene(self, image_base64: str, instruction: str) -> dict:
        """分析场景，理解用户指令并推理空间关系

        Args:
            image_base64: base64 编码的图片
            instruction: 用户编辑指令

        Returns:
            结构化的场景信息
        """
        provider = settings.vlm_provider
        prompt = self._build_prompt(instruction)

        if provider == "openai":
            return self._call_openai(image_base64, prompt)
        elif provider == "qwen":
            return self._call_qwen(image_base64, prompt)
        elif provider == "claude":
            return self._call_claude(image_base64, prompt)
        else:
            raise ValueError(f"Unsupported VLM provider: {provider}")

    def _build_prompt(self, instruction: str) -> str:
        return f"""你是一个专业的图像编辑助手。分析这张图片，理解用户的编辑指令。

用户指令："{instruction}"

请输出 JSON（不要 markdown 包裹）：
{{
  "target_object": "要参考/交互的已有物体名称",
  "target_bbox": [x1, y1, x2, y2],
  "new_object": "要添加的新物体名称",
  "description": "新物体的详细外观描述（用于图像生成 prompt）",
  "spatial_relation": "新物体与参考物体的空间位置关系描述",
  "estimated_region": [x1, y1, x2, y2],
  "scale_hint": "新物体的大小比例描述"
}}"""

    def _call_openai(self, image_base64: str, prompt: str) -> dict:
        import base64
        response = self.client.chat.completions.create(
            model=settings.openai_model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:image/png;base64,{image_base64}"
                            },
                        },
                    ],
                }
            ],
            response_format={"type": "json_object"},
        )
        result = json.loads(response.choices[0].message.content)
        self._validate(result)
        return result

    def _call_qwen(self, image_base64: str, prompt: str) -> dict:
        response = self.client.chat.completions.create(
            model=settings.qwen_model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": f"data:image/png;base64,{image_base64}",
                        },
                    ],
                }
            ],
        )
        content = response.choices[0].message.content
        # 移除可能的 markdown 包裹
        content = content.strip().removeprefix("```json").removesuffix("```").strip()
        result = json.loads(content)
        self._validate(result)
        return result

    def _call_claude(self, image_base64: str, prompt: str) -> dict:
        import base64
        response = self.client.messages.create(
            model=settings.claude_model,
            max_tokens=1024,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": "image/png",
                                "data": image_base64,
                            },
                        },
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )
        content = response.content[0].text
        content = content.strip().removeprefix("```json").removesuffix("```").strip()
        result = json.loads(content)
        self._validate(result)
        return result

    def _validate(self, result: dict):
        required = ["target_object", "new_object", "description", "spatial_relation"]
        for key in required:
            if key not in result:
                raise ValueError(f"VLM 返回缺少字段: {key}")
