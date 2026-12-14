import pymysql

# Patch version_info so Django 5.1 accepts PyMySQL as a drop-in MySQLdb driver
pymysql.version_info = (2, 2, 1, "final", 0)
pymysql.install_as_MySQLdb()
