---
layout: default
title: Blog
permalink: /blog/
---

# Blog

Notes on papers, experiments, and research ideas.

<div class="post-list">
{% for post in site.posts %}
  <article>
    <time>{{ post.date | date: "%b %-d, %Y" }}</time>
    <div>
      <h2><a href="{{ post.url | relative_url }}">{{ post.title }}</a></h2>
      {% if post.excerpt %}<p>{{ post.excerpt | strip_html | truncate: 180 }}</p>{% endif %}
    </div>
  </article>
{% else %}
  <p>No posts yet.</p>
{% endfor %}
</div>
