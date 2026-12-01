"""Read actionable controls from Android's UIAutomator hierarchy."""
import json
import re
import sys
import xml.etree.ElementTree as ET


def controls(xml, package):
    start, end = xml.find("<hierarchy"), xml.rfind("</hierarchy>")
    if start < 0 or end < start:
        raise ValueError("Android не вернул дерево экрана.")
    root = ET.fromstring(xml[start:end + len("</hierarchy>")])
    found = False
    result = []
    for node in root.iter("node"):
        if node.get("package") != package:
            continue
        found = True
        if node.get("clickable") != "true" or node.get("enabled") != "true":
            continue
        bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
        if not bounds:
            continue
        x1, y1, x2, y2 = map(int, bounds.groups())
        if x1 >= x2 or y1 >= y2:
            continue
        label = ""
        if node.get("password") != "true" and not node.get("class", "").endswith("EditText"):
            label = (node.get("content-desc") or node.get("text", ""))[:100]
        result.append({"id": node.get("resource-id", ""), "label": label,
                       "center": [(x1 + x2) // 2, (y1 + y2) // 2]})
    if not found:
        raise ValueError("Пакет отсутствует на экране.")
    return result


if __name__ == "__main__":
    try:
        items = controls(sys.stdin.read(), sys.argv[1])
        if len(sys.argv) > 2:
            matches = [item for item in items if item["id"] == sys.argv[2]]
            if len(matches) != 1:
                raise ValueError(f"Доступных кнопок с таким ID: {len(matches)}. Нажатие отменено.")
            items = matches[0]["center"]
        print(json.dumps(items, ensure_ascii=False))
    except (ValueError, ET.ParseError) as error:
        sys.exit(str(error))
