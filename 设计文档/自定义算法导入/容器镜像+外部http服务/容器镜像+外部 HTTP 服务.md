我现在测试用的镜像，是用这两个文件构建的：

```
D:\low-altitude-logistics\examples\container_safety_demo\Dockerfile
D:\low-altitude-logistics\examples\container_safety_demo\runner.py
```

然后执行：

```
docker build -t low-altitude-container-safety-demo:latest D:\low-altitude-logistics\examples\container_safety_demo
```

这一步得到本地镜像：

```
low-altitude-container-safety-demo:latest
```

再执行：

```
docker save low-altitude-container-safety-demo:latest `
  -o D:\low-altitude-logistics\work\container-safety-demo.tar
```

这一步得到上传文件：

```
D:\low-altitude-logistics\work\container-safety-demo.tar
```

这个 `.tar` 文件就是把 Docker 镜像打包后得到的文件。

**用户必须遵守的约定**

你可以把平台想成一个人，把用户算法想成另一个人。

平台会问算法两种问题：

```
validate：你能正常启动吗？
execute：请你正式计算结果。
```

算法必须听懂这两个词，并且返回 JSON。

**Docker 用户要做什么**

用户自己的 Docker 项目至少要有：

```
Dockerfile
runner.py
```

`Dockerfile` 负责“制作镜像”：

```
FROM python:3.12-slim
WORKDIR /algorithm
COPY runner.py /algorithm/runner.py
USER nobody
ENTRYPOINT ["python", "/algorithm/runner.py"]
```

`runner.py` 负责“接收平台请求并返回结果”：

```
import json
import sys
from pathlib import Path


def main():
    # 平台会把请求文件路径作为参数传进来
    # 固定格式：--request-file /request/request.json
    if len(sys.argv) != 3 or sys.argv[1] != "--request-file":
        raise SystemExit("expected --request-file /request/request.json")

    request = json.loads(
        Path(sys.argv[2]).read_text(encoding="utf-8")
    )

    action = request.get("action")

    # 第一次：平台只检查算法能不能启动
    if action == "validate":
        print(json.dumps({
            "ok": True,
            "output": {"valid": True}
        }))
        return

    # 第二次：平台正式要求算法计算
    if action == "execute":
        input_data = request.get("input", {})
        parameters = request.get("parameters", {})

        # 这里调用你自己的算法
        # result = your_algorithm(input_data, parameters)

        result = {
            "safe": True,
            "violations": []
        }

        print(json.dumps({
            "ok": True,
            "output": result
        }))
        return

    print(json.dumps({
        "ok": False,
        "message": "unknown action"
    }))


if __name__ == "__main__":
    main()
```

平台启动你的镜像时，相当于执行：

```
你的镜像 --request-file /request/request.json
```

平台会把请求写到：

```
/request/request.json
```

比如安全检测算法收到：

```
{
  "action": "execute",
  "input": {
    "routes": [],
    "vehicles": [],
    "obstacles": []
  },
  "parameters": {}
}
```

你的程序必须输出：

```
{
  "ok": true,
  "output": {
    "safe": true,
    "violations": []
  }
}
```

如果是 UAV 路径算法，就必须输出路线：

```
{
  "ok": true,
  "output": {
    "route": [
      {
        "lon": 116.397,
        "lat": 39.908,
        "altitude_m": 60
      },
      {
        "lon": 116.399,
        "lat": 39.909,
        "altitude_m": 60
      }
    ],
    "distance_m": 203,
    "planner": "my_uav_algorithm",
    "safety": {
      "safe": true,
      "violations": []
    }
  }
}
```

最后只能打印 JSON，不要打印这些内容：

```
print("算法开始运行")
print("正在加载模型")
```

因为平台会把标准输出当成 JSON 读取，多打印一句普通文字就可能解析失败。调试信息应放到返回结果的：

```
"logs": "算法执行完成"
```

**外部 HTTP 服务用户要做什么**

用户可以有一个很大的项目：

```
我的算法项目/
  model/
  data/
  planner.py
  train.py
  ros_node/
  server.py
```

只需要在项目里提供一个 HTTP 接口，例如：

```
POST /plan
```

平台会先发送检查请求：

```
{
  "action": "validate",
  "input": {},
  "parameters": {}
}
```

你的接口返回：

```
{
  "ok": true,
  "output": {
    "valid": true
  }
}
```

然后平台正式运行时发送：

```
{
  "action": "execute",
  "input": {
    "start": {
      "lon": 116.397,
      "lat": 39.908
    },
    "destination": {
      "lon": 116.399,
      "lat": 39.909
    },
    "obstacles": []
  },
  "parameters": {
    "altitude_m": 60
  }
}
```

你的 `/plan` 接口调用项目内部真正的算法，然后返回：

```
{
  "ok": true,
  "output": {
    "route": [
      {
        "lon": 116.397,
        "lat": 39.908,
        "altitude_m": 60
      },
      {
        "lon": 116.399,
        "lat": 39.909,
        "altitude_m": 60
      }
    ],
    "distance_m": 203,
    "planner": "my_rrt_algorithm",
    "safety": {
      "safe": true,
      "violations": []
    }
  }
}
```

**最简单的记法**

```
validate = 平台问：你能启动吗？
execute  = 平台问：现在请正式计算。
input    = 平台给你的数据。
parameters = 用户填写的算法参数。
output   = 你的算法计算结果。
```

Docker 镜像和 HTTP 服务的区别只是：

```
Docker：平台启动你的“小电脑盒子”
HTTP：平台访问你已经启动好的服务
```

但两者都必须遵守同一套 `validate / execute / input / parameters / output` 约定。